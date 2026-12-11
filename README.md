# Buscador para Power BI

Visual personalizado de Power BI para filtrar los datos de la página escribiendo texto, por ejemplo un nombre o un DNI.

## Funcionalidades

- Tiene un único cuadro de búsqueda que busca a la vez en todos los campos que arrastres al visual (por ejemplo, Nombre y DNI), sin tener que elegir en cuál.
- Ignora mayúsculas y acentos ("perez" encuentra "Pérez"). Si escribes varias palabras, todas deben aparecer en la misma fila.
- Filtra el resto de visuales de la página como cualquier segmentación. Si cambian otros filtros de la página, recalcula el resultado.
- Solo filtra a partir de un mínimo de caracteres (2 por defecto), configurable en la sección "Búsqueda" del panel de formato.
- Recuerda el texto buscado al cambiar de página o recargar el informe.

## Cómo instalarlo

- En Power BI Desktop, abre el menú de visualizaciones, pulsa los tres puntos y elige "Importar un objeto visual desde un archivo".
- Selecciona Buscador.pbiviz.
- Añade el visual al informe y arrastra tus campos (por ejemplo, Nombre y DNI) al campo "Campos de búsqueda".
