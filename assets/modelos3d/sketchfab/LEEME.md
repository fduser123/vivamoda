# Descarga manual · siete modelos de Sketchfab

Objetivo: descargar los siete modelos exactos de la ficha y dejarlos en esta carpeta.
Después se optimizan, se generan copias y se distribuyen por los rieles, estantes,
colgadores y exibidores de `/tienda-virtual-realidad` y `/ambientes-tienda`.

No subas los ZIP al chat. Déjalos en esta carpeta del proyecto:

`assets/modelos3d/sketchfab/`

## Modelos y enlaces

| Archivo que debes dejar | Modelo | Autor | Enlace |
|---|---|---|---|
| `vestido-blanco.zip` | White Evening Gown Dress | Style3D CG | https://sketchfab.com/3d-models/white-evening-gown-dress-1f77c65b1542428f89b10f538b771ce4 |
| `bolso-simple.zip` | Simple Handbag (Mockup Asset) GameReady | kane_sk06 | https://sketchfab.com/3d-models/none-c79e728aab9042aea6865889a130ab5f |
| `collar-oro.zip` | Gold necklace / chain | Mckai | https://sketchfab.com/3d-models/none-8bb2ebea4fbd4a3a9b21cba9f5d5fdc8 |
| `pantalon.zip` | pants | MalahovaVladislava | https://sketchfab.com/3d-models/pants-7500ac8741ec421e873eb73373b6f5c6 |
| `camisa-formal.zip` | Realistic Dress Shirt | MotionStudioArts | https://sketchfab.com/3d-models/realistic-dress-shirt-8f4a3d4214f04faf9de3995b7ab657c0 |
| `chaqueta-denim.zip` | Modern Denim Jacket | OsvaldoOrtega | https://sketchfab.com/3d-models/none-588fedde7a0a4c5e8a9c6986fb110947 |
| `zapatillas-beige.zip` | beige cute Sneakers | biea5930 | https://sketchfab.com/3d-models/none-ba7b63c23a4e470088b8bf90d6f85ab3 |

Los enlaces abren la ficha del modelo. Si Sketchfab pide iniciar sesión, usa una
cuenta gratuita; la descarga está habilitada por el autor.

## Cómo descargar

1. Abre cada enlace.
2. Pulsa **Download 3D Model**.
3. Elige el formato **glTF** (`.gltf` / `.glb`) e incluye las texturas.
   No hace falta descargar USDZ ni el formato fuente.
4. Guarda el ZIP descargado en esta carpeta con el nombre de la tabla.
5. Si el navegador descarga una carpeta en vez de un ZIP, renómbrala con el
   mismo nombre sin extensión: `vestido-blanco/`, `bolso-simple/`, etc.

## Licencia y atribución

Los siete modelos son **CC-BY 4.0**. Se pueden usar comercialmente citando al
autor y enlazando la ficha original. La atribución quedará en
`backend/public/models/exhibidores/ATTRIBUTIONS.md` y en las etiquetas de la
colección.

## Qué haré cuando estén

- Importar los siete archivos y generar GLB optimizados en
  `backend/public/models/exhibidores/sketchfab/`.
- Reducir la malla y las texturas para que se puedan clonar sin tumbar los FPS.
- Generar copias con materiales compartidos.
- Colgarlos en los rieles, doblarlos en estantes y llevarlos a los exibidores
  de las dos tiendas, adaptando cada pieza al hueco real.
- Verificar la carga de los siete archivos, las copias y las colisiones.

Cuando termines, escribe simplemente **“listo”** y continúo desde aquí.
