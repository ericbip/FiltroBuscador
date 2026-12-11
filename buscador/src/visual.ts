"use strict";

import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import { AdvancedFilter, BasicFilter, IFilterColumnTarget } from "powerbi-models";
import "./../style/visual.less";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import IVisualEventService = powerbi.extensibility.IVisualEventService;
import DataView = powerbi.DataView;
import FilterAction = powerbi.FilterAction;
import VisualUpdateType = powerbi.VisualUpdateType;

import { VisualFormattingSettingsModel } from "./settings";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEBOUNCE_MS = 250;

interface Row {
    text: string;                 // texto normalizado de toda la fila (todos los campos)
    key: powerbi.PrimitiveValue;  // valor del campo por el que se filtra
}

/** Quita acentos y pasa a minúsculas: "Pérez" -> "perez". */
function normalize(value: string): string {
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
}

function svgIcon(paths: string[], viewBox = "0 0 16 16"): SVGSVGElement {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.6");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const d of paths) {
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("d", d);
        svg.appendChild(p);
    }
    return svg;
}

export class Visual implements IVisual {
    private host: IVisualHost;
    private events: IVisualEventService;
    private formattingSettings: VisualFormattingSettingsModel;
    private formattingSettingsService: FormattingSettingsService;

    private root: HTMLElement;
    private input: HTMLInputElement;
    private clearButton: HTMLButtonElement;
    private status: HTMLElement;

    private rows: Row[] = [];
    private columnNames: string[] = [];
    private target: IFilterColumnTarget | null = null;

    private debounceTimer: number | undefined;
    private lastSignature: string | null = null;
    private restoredFromState = false;

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.events = options.host.eventService;
        this.formattingSettingsService = new FormattingSettingsService();

        this.root = document.createElement("div");
        this.root.className = "buscador";

        const field = document.createElement("label");
        field.className = "buscador__field";

        const icon = svgIcon(["M7 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z", "m11 11 3.5 3.5"]);
        icon.setAttribute("class", "buscador__icon");

        this.input = document.createElement("input");
        this.input.type = "text";
        this.input.className = "buscador__input";
        this.input.autocomplete = "off";
        this.input.spellcheck = false;
        this.input.setAttribute("aria-label", "Buscar");

        this.clearButton = document.createElement("button");
        this.clearButton.type = "button";
        this.clearButton.className = "buscador__clear";
        this.clearButton.hidden = true;
        this.clearButton.setAttribute("aria-label", "Borrar búsqueda");
        this.clearButton.appendChild(svgIcon(["M3 3l10 10", "M13 3 3 13"]));

        field.append(icon, this.input, this.clearButton);

        this.status = document.createElement("div");
        this.status.className = "buscador__status";
        this.status.setAttribute("role", "status");
        this.status.setAttribute("aria-live", "polite");

        this.root.append(field, this.status);
        options.element.appendChild(this.root);

        this.input.addEventListener("input", () => this.onInput());
        this.input.addEventListener("keydown", (e: KeyboardEvent) => {
            // Evita que Power BI intercepte teclas mientras se escribe
            e.stopPropagation();
            if (e.key === "Enter") {
                this.commit();
            } else if (e.key === "Escape") {
                this.clear();
            }
        });
        this.clearButton.addEventListener("click", () => {
            this.clear();
            this.input.focus();
        });
    }

    public update(options: VisualUpdateOptions) {
        this.events.renderingStarted(options);

        try {
            const dataView: DataView | undefined = options.dataViews && options.dataViews[0];

            this.formattingSettings = this.formattingSettingsService.populateFormattingSettingsModel(
                VisualFormattingSettingsModel,
                dataView
            );

            this.applyAppearance();

            // Si hay más de 30.000 filas, pedimos el resto antes de calcular coincidencias
            if (dataView?.metadata?.segment) {
                this.host.fetchMoreData(true);
            }

            this.loadRows(dataView);
            this.restoreSavedText(dataView);

            const hasFields = this.target !== null;
            this.input.disabled = !hasFields;
            this.input.placeholder = hasFields ? this.placeholderText() : "";

            // Si cambian los datos (otro filtro de la página), recalcula el filtro activo
            if (hasFields && (options.type & VisualUpdateType.Data) && this.isActive(this.input.value)) {
                this.applyFilter(this.input.value, true);
            }

            this.refreshUi();
            this.events.renderingFinished(options);
        } catch (error) {
            console.error("Buscador: error en update", error);
            this.events.renderingFailed(options, String(error));
        }
    }

    public getFormattingModel(): powerbi.visuals.FormattingModel {
        return this.formattingSettingsService.buildFormattingModel(this.formattingSettings);
    }

    // ---------------------------------------------------------------- datos

    private loadRows(dataView?: DataView) {
        this.rows = [];
        this.columnNames = [];
        this.target = null;

        const table = dataView?.table;
        if (!table || !table.columns || table.columns.length === 0) {
            return;
        }

        const columns = table.columns;
        this.columnNames = columns.map(c => c.displayName);

        // Campo por el que se filtra: el elegido en el panel o, en automático,
        // el que tiene más valores distintos (p. ej. el DNI frente al nombre).
        let keyIndex = this.formattingSettings.searchCard.keyColumn.value - 1;
        if (keyIndex < 0 || keyIndex >= columns.length) {
            const distinct = columns.map(() => new Set<unknown>());
            for (const row of table.rows) {
                row.forEach((v, i) => distinct[i].add(v));
            }
            keyIndex = 0;
            let best = -1;
            distinct.forEach((set, i) => {
                if (set.size > best) {
                    best = set.size;
                    keyIndex = i;
                }
            });
        }

        const queryName = columns[keyIndex].queryName || "";
        const dot = queryName.indexOf(".");
        if (dot <= 0) {
            return; // no es una columna del modelo (p. ej. una medida): no se puede filtrar
        }
        this.target = {
            table: queryName.substring(0, dot),
            column: queryName.substring(dot + 1)
        };

        this.rows = table.rows.map(row => ({
            text: normalize(row.map(v => (v === null || v === undefined ? "" : String(v))).join(" ")),
            key: row[keyIndex]
        }));
    }

    private restoreSavedText(dataView?: DataView) {
        if (this.restoredFromState) {
            return;
        }
        this.restoredFromState = true;
        const saved = dataView?.metadata?.objects?.["state"]?.["text"];
        if (typeof saved === "string" && saved.length > 0) {
            this.input.value = saved;
        }
    }

    // --------------------------------------------------------------- filtro

    private minChars(): number {
        return Math.max(1, this.formattingSettings.searchCard.minChars.value || 1);
    }

    private isActive(text: string): boolean {
        return text.trim().length >= this.minChars();
    }

    private findMatches(text: string): { keys: powerbi.PrimitiveValue[]; count: number } {
        const terms = normalize(text).split(/\s+/).filter(Boolean);
        const keys = new Set<powerbi.PrimitiveValue>();
        let count = 0;
        for (const row of this.rows) {
            if (terms.every(t => row.text.includes(t))) {
                count++;
                if (row.key !== null && row.key !== undefined && row.key !== "") {
                    keys.add(row.key);
                }
            }
        }
        return { keys: Array.from(keys), count };
    }

    private applyFilter(text: string, onlyIfChanged: boolean) {
        if (!this.target) {
            return;
        }
        const { keys, count } = this.findMatches(text);
        const signature = `${count}:${keys.join("|")}`;
        if (onlyIfChanged && signature === this.lastSignature) {
            return;
        }
        this.lastSignature = signature;

        if (count === this.rows.length) {
            // Todo coincide: no hace falta filtrar
            this.host.applyJsonFilter(null as never, "general", "filter", FilterAction.remove);
        } else if (keys.length === 0) {
            // Sin coincidencias: filtro imposible (vacío Y no vacío) para que la página quede vacía
            const none = new AdvancedFilter(this.target, "And", { operator: "IsBlank" }, { operator: "IsNotBlank" });
            this.host.applyJsonFilter(none, "general", "filter", FilterAction.merge);
        } else {
            const filter = new BasicFilter(this.target, "In", keys as (string | number | boolean)[]);
            this.host.applyJsonFilter(filter, "general", "filter", FilterAction.merge);
        }
    }

    private removeFilter() {
        if (this.lastSignature !== null) {
            this.lastSignature = null;
            this.host.applyJsonFilter(null as never, "general", "filter", FilterAction.remove);
        }
    }

    // ------------------------------------------------------------ interacción

    private onInput() {
        this.clearButton.hidden = this.input.value.length === 0;
        window.clearTimeout(this.debounceTimer);
        this.debounceTimer = window.setTimeout(() => this.commit(), DEBOUNCE_MS);
    }

    private commit() {
        window.clearTimeout(this.debounceTimer);
        const text = this.input.value;

        if (this.isActive(text)) {
            this.applyFilter(text, false);
        } else {
            this.removeFilter();
        }
        this.persistText(text);
        this.refreshUi();
    }

    private clear() {
        window.clearTimeout(this.debounceTimer);
        this.input.value = "";
        this.removeFilter();
        this.persistText("");
        this.refreshUi();
    }

    private persistText(text: string) {
        this.host.persistProperties({
            merge: [{ objectName: "state", selector: null, properties: { text } }]
        });
    }

    // ------------------------------------------------------------------- UI

    private placeholderText(): string {
        const custom = this.formattingSettings.searchCard.placeholder.value;
        if (custom && custom.trim().length > 0) {
            return custom;
        }
        return `Buscar en: ${this.columnNames.join(", ")}`;
    }

    private refreshUi() {
        const text = this.input.value;
        this.clearButton.hidden = text.length === 0;

        let message = "";
        let highlight = false;

        if (!this.target) {
            message = this.columnNames.length > 0
                ? "El campo a filtrar debe ser una columna del modelo, no una medida."
                : "Arrastra Nombre, DNI… al campo «Campos de búsqueda».";
            highlight = true;
        } else if (text.trim().length > 0 && !this.isActive(text)) {
            message = `Escribe al menos ${this.minChars()} caracteres.`;
        } else if (this.isActive(text) && this.formattingSettings.searchCard.showCount.value) {
            const { count } = this.findMatches(text);
            message = count === 0
                ? "Sin resultados."
                : count === 1 ? "1 coincidencia." : `${count} coincidencias.`;
            highlight = count === 0;
        }

        this.status.textContent = message;
        this.status.classList.toggle("buscador__status--empty", highlight);
    }

    private applyAppearance() {
        const a = this.formattingSettings.appearanceCard;
        const style = this.root.style;
        style.setProperty("--bs-font-size", `${a.fontSize.value}px`);
        style.setProperty("--bs-text", a.textColor.value.value);
        style.setProperty("--bs-bg", a.backgroundColor.value.value);
        style.setProperty("--bs-border", a.borderColor.value.value);
        style.setProperty("--bs-accent", a.accentColor.value.value);
    }
}
