# Radio Collector

Aplicación web estática para recopilar emisoras desde fichas de Online Radio Box y favoritos GPX de OsmAnd.

## Uso

Abre la aplicación publicada en GitHub Pages. No requiere Python, servidor local ni instalación de paquetes.

1. Copia el texto de una ficha de Online Radio Box y pégalo en **Ficha de la emisora**.
2. Completa opcionalmente el estado y la ciudad si no se detectan automáticamente.
3. Importa un GPX exportado desde OsmAnd para fusionar favoritos existentes.
4. Exporta el catálogo como GPX para OsmAnd, CSV UTF-8, JSON o M3U.

## Datos y respaldo

Los datos se guardan en el almacenamiento local del navegador mediante `localStorage`. No se envían a GitHub ni se sincronizan automáticamente entre dispositivos. Exporta regularmente JSON o GPX para conservar una copia y trasladarla a otro dispositivo.

La deduplicación utiliza la URL de Online Radio Box y, si no existe, el nombre junto con la ciudad. El GPX exportado utiliza waypoints y `osmand:type` para conservar la clasificación estado/ciudad.

**Nota M3U:** se incluyen las URL de ficha disponibles; estas no necesariamente son direcciones directas de audio.
