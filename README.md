# Radio Collector

Aplicación web local para acumular emisoras de radio desde favoritos GPX de OsmAnd y fichas copiadas de Online Radio Box.

## Requisitos

- Python 3.9 o superior.
- No requiere Flask ni instalar paquetes externos.

## Ejecutar en Termux / Linux

```bash
cd ~/Sync
python app.py
```

Abre en el mismo dispositivo: **http://127.0.0.1:8080**

Detén el servidor con `Ctrl+C`.

## Uso

1. **Importar GPX:** selecciona un archivo `.gpx` exportado desde OsmAnd. Se leen los waypoints, coordenadas, elevación, fecha, descripción y tipo/subgrupo. También se conservan los grupos de `osmand:points_groups`.
2. **Online Radio Box:** pega el texto copiado de la ficha. Estado, ciudad, latitud y longitud se pueden completar manualmente.
3. La lista se ordena por **estado → ciudad → nombre**. Puedes borrar una emisora o vaciar la lista (con confirmación).
4. Exporta el acumulado a GPX OsmAnd, CSV UTF-8, JSON jerárquico estado/ciudad o M3U. El M3U usa la URL de la ficha de RadioBox disponible en los datos; no equivale a una URL directa de streaming.

## Persistencia y duplicados

La base `radios_db.json` se crea automáticamente junto a `app.py`. Cada importación se fusiona con los datos existentes. La deduplicación usa primero `url_radiobox`; si no existe, usa la combinación `(nombre, ciudad)`.

El JSON contiene `radios` y `points_groups`. Cada emisora utiliza los campos: `id`, `nombre`, `estado`, `ciudad`, `subgrupo`, `frecuencia`, `estilos`, `direccion`, `telefono`, `email`, `facebook`, `sitio_web`, `url_radiobox`, `lat`, `lon`, `ele`, `fecha`, `descripcion`.

## Alcance

El servidor escucha únicamente en `127.0.0.1`, por lo que no se expone a la red local. GitHub Pages no puede ejecutar Python: la aplicación debe iniciarse localmente con `python app.py`. El archivo `index.html` de Pages muestra estas instrucciones; la interfaz real la entrega el servidor local.
