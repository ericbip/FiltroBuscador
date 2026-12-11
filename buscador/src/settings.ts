"use strict";

import powerbi from "powerbi-visuals-api";
import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";

import Card = formattingSettings.SimpleCard;
import Slice = formattingSettings.Slice;
import Model = formattingSettings.Model;
import ValidatorType = powerbi.visuals.ValidatorType;

class SearchCard extends Card {
    placeholder = new formattingSettings.TextInput({
        name: "placeholder",
        displayName: "Texto de ayuda",
        value: "",
        placeholder: "Automático: Buscar en…"
    });

    minChars = new formattingSettings.NumUpDown({
        name: "minChars",
        displayName: "Mínimo de caracteres",
        value: 2,
        options: {
            minValue: { type: ValidatorType.Min, value: 1 },
            maxValue: { type: ValidatorType.Max, value: 10 }
        }
    });

    keyColumn = new formattingSettings.NumUpDown({
        name: "keyColumn",
        displayName: "Campo a filtrar (0 = automático)",
        value: 0,
        options: {
            minValue: { type: ValidatorType.Min, value: 0 },
            maxValue: { type: ValidatorType.Max, value: 20 }
        }
    });

    showCount = new formattingSettings.ToggleSwitch({
        name: "showCount",
        displayName: "Mostrar coincidencias",
        value: true
    });

    name: string = "search";
    displayName: string = "Búsqueda";
    slices: Slice[] = [this.placeholder, this.minChars, this.keyColumn, this.showCount];
}

class AppearanceCard extends Card {
    fontSize = new formattingSettings.NumUpDown({
        name: "fontSize",
        displayName: "Tamaño de texto",
        value: 14,
        options: {
            minValue: { type: ValidatorType.Min, value: 8 },
            maxValue: { type: ValidatorType.Max, value: 40 }
        }
    });

    textColor = new formattingSettings.ColorPicker({
        name: "textColor",
        displayName: "Color del texto",
        value: { value: "#1F2937" }
    });

    backgroundColor = new formattingSettings.ColorPicker({
        name: "backgroundColor",
        displayName: "Fondo",
        value: { value: "#FFFFFF" }
    });

    borderColor = new formattingSettings.ColorPicker({
        name: "borderColor",
        displayName: "Borde",
        value: { value: "#B8C0CC" }
    });

    accentColor = new formattingSettings.ColorPicker({
        name: "accentColor",
        displayName: "Color de énfasis",
        value: { value: "#0F6E6E" }
    });

    name: string = "appearance";
    displayName: string = "Apariencia";
    slices: Slice[] = [this.fontSize, this.textColor, this.backgroundColor, this.borderColor, this.accentColor];
}

export class VisualFormattingSettingsModel extends Model {
    searchCard = new SearchCard();
    appearanceCard = new AppearanceCard();
    cards = [this.searchCard, this.appearanceCard];
}
