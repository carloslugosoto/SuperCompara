"""
price_sync.py
=============
Responsabilidad: Lógica de negocio pura de sincronización de precios.
Toma ScrapedProduct (data cruda del scraper), normaliza los nombres contra
el catálogo en Supabase, y ejecuta el UPSERT de precios en la tabla `prices`.

NO contiene lógica de navegación web — eso es tarea de scrapers/.
Cumple BestPractices §3-C (Separación de Responsabilidades), §3-A (Type Hints),
§3-B (try/except), §3-E (docstrings).
"""

import os
from loguru import logger
from supabase import create_client, Client
from scrapers.emporium_scraper import ScrapedProduct


# ---------------------------------------------------------------------------
# Mapa de categorías del Emporium → IDs de categoría en SuperCompara DB
# ---------------------------------------------------------------------------
CATEGORY_MAP: dict[str, str] = {
    # Clave: fragmento del código de categoría Emporium (parcial match)
    # Valor: category_id en la tabla `products` de SuperCompara
    "01ASEO.0107AROP": "hogar",       # Aseo y cuidado ropa → Limpieza del Hogar
    "01ASEO.0109LIMP": "hogar",       # Limpiadores → Limpieza del Hogar
    "01ASEO":          "hogar",       # Aseo en general → Limpieza del Hogar
    "02BEBI":          "bebidas",     # Bebidas y Licores
    "03CARN":          "carniceria",  # Carnicería
    "04VITA":          "frutas",      # Frutas, Hortalizas y Tubérculos
    "05LACT":          "charcuteria", # Lácteos y Charcutería
    "06PANA":          "panaderia",   # Panadería y Pastelería
    "07VIVE":          "viveres",     # Víveres
    "08CUID":          "aseo",        # Cuidado Personal
}


def map_category(category_raw: str) -> str:
    """
    Convierte el código de categoría crudo de Emporium al ID de categoría de SuperCompara.
    Usa matching por prefijo (el más largo que coincida gana), dando prioridad a sub-categorías.

    Args:
        category_raw: Código como "01ASEO.0107AROP.010706DPOL".

    Returns:
        ID de categoría en SuperCompara (ej. "viveres") o "viveres" por defecto.
    """
    # Ordenar de más largo a más corto para que los sub-códigos tengan prioridad
    sorted_keys = sorted(CATEGORY_MAP.keys(), key=len, reverse=True)
    for key in sorted_keys:
        if category_raw.startswith(key):
            return CATEGORY_MAP[key]
    return "viveres"  # Categoría por defecto si no hay mapping


async def sync_prices_to_supabase(
    scraped_products: list[ScrapedProduct],
    supermarket_id: str,
    supabase: Client
) -> tuple[int, int, int]:
    """
    Sincroniza los productos y precios extraídos por el scraper en la base de datos.

    Flujo por cada ScrapedProduct:
      1. Buscar si el producto ya existe en `products` (por nombre+marca).
      2. Si existe: actualizar solo el precio en `prices`.
      3. Si NO existe: insertar el producto nuevo en `products`, luego insertar el precio.
      4. En ambos casos: usar UPSERT en `prices` para mantener la integridad histórica.

    Args:
        scraped_products: Lista de productos crudos del scraper.
        supermarket_id: UUID del Emporium en la tabla `supermarkets`.
        supabase: Cliente inicializado de Supabase.

    Returns:
        Tupla (new_products, updated_prices, errors): conteos de operaciones.
    """
    new_products_count = 0
    updated_prices_count = 0
    errors_count = 0

    logger.info(f"Iniciando sincronización de {len(scraped_products)} productos para {supermarket_id}...")

    # Pre-cargar catálogo existente para evitar N queries (1 sola consulta a la BD)
    existing_catalog = await _fetch_existing_catalog(supabase)
    logger.debug(f"Catálogo existente cargado: {len(existing_catalog)} productos.")

    for sp in scraped_products:
        try:
            # 1. Normalizar el nombre del producto
            normalized_name = _normalize_product_name(sp.name)
            lookup_key = f"{normalized_name}|{sp.brand.lower()}"

            # 2. Buscar o crear el producto en el catálogo
            if lookup_key in existing_catalog:
                product_id = existing_catalog[lookup_key]
                logger.debug(f"Producto existente encontrado: '{sp.name}' → {product_id}")
            else:
                # Nuevo producto: insertar en `products`
                product_id = await _insert_new_product(supabase, sp)
                if not product_id:
                    errors_count += 1
                    continue

                existing_catalog[lookup_key] = product_id
                new_products_count += 1
                logger.info(f"Nuevo producto insertado: '{sp.name}' ({product_id})")

            # 3. UPSERT el precio actual en la tabla `prices`
            # (BestPractices §2-D: nunca borrar precios, siempre upsert)
            if sp.price_usd > 0:
                await _upsert_price(supabase, product_id, supermarket_id, sp.price_usd, sp.image_url)
                updated_prices_count += 1

        except Exception as e:
            # BestPractices §3-B: nunca colapsar por un producto individual
            logger.error(f"Error sincronizando '{sp.name}': {e}")
            errors_count += 1
            continue

    logger.success(
        f"Sincronización completada → "
        f"Nuevos: {new_products_count} | "
        f"Precios actualizados: {updated_prices_count} | "
        f"Errores: {errors_count}"
    )
    return new_products_count, updated_prices_count, errors_count


# ---------------------------------------------------------------------------
# Funciones auxiliares privadas
# ---------------------------------------------------------------------------

async def _fetch_existing_catalog(supabase: Client) -> dict[str, str]:
    """
    Descarga el catálogo existente de Supabase en un diccionario de búsqueda rápida.
    La clave es "nombre_normalizado|marca_lower" y el valor es el UUID del producto.

    Args:
        supabase: Cliente de Supabase.

    Returns:
        Diccionario de lookup: { "harina maiz precocida|p.a.n.": "uuid..." }
    """
    response = supabase.table("products").select("id, name, brand").execute()
    catalog: dict[str, str] = {}
    for row in (response.data or []):
        key = f"{_normalize_product_name(row['name'])}|{row.get('brand', '').lower()}"
        catalog[key] = row["id"]
    return catalog


async def _insert_new_product(supabase: Client, sp: ScrapedProduct) -> str | None:
    """
    Inserta un nuevo producto en la tabla `products`.

    Args:
        supabase: Cliente de Supabase.
        sp: ScrapedProduct con los datos del nuevo producto.

    Returns:
        UUID del producto recién insertado, o None si hubo un error.
    """
    category_id = map_category(sp.category_raw)
    payload = {
        "name": sp.name,
        "brand": sp.brand,
        "category_id": category_id,
        "size": sp.size,
        "image_url": sp.image_url,
    }
    try:
        response = supabase.table("products").insert(payload).execute()
        if response.data:
            return response.data[0]["id"]
    except Exception as e:
        logger.error(f"Error insertando producto '{sp.name}': {e}")
    return None


async def _upsert_price(
    supabase: Client,
    product_id: str,
    supermarket_id: str,
    price_usd: float,
    image_url: str
) -> None:
    """
    Inserta o actualiza el precio de un producto en un supermercado específico.
    Usa UPSERT con conflicto en (product_id, supermarket_id).

    Args:
        supabase: Cliente de Supabase.
        product_id: UUID del producto en `products`.
        supermarket_id: UUID del supermercado en `supermarkets`.
        price_usd: Precio scrapeado en dólares (USD).
        image_url: URL de la imagen del producto para actualizar si estaba vacía.
    """
    payload = {
        "product_id": product_id,
        "supermarket_id": supermarket_id,
        "price_usd": price_usd,
    }
    supabase.table("prices").upsert(
        payload,
        on_conflict="product_id,supermarket_id"
    ).execute()

    # Actualizar la imagen del producto si el campo estaba vacío
    if image_url:
        supabase.table("products").update(
            {"image_url": image_url}
        ).eq("id", product_id).eq("image_url", "").execute()


def _normalize_product_name(name: str) -> str:
    """
    Normaliza el nombre de un producto para la búsqueda de duplicados.
    Convierte a minúsculas, elimina espacios extras y caracteres especiales.

    Args:
        name: Nombre crudo del producto (ej. "Harina  P.A.N. 1Kg  ").

    Returns:
        Nombre normalizado (ej. "harina pan 1kg").
    """
    import re
    normalized = name.lower().strip()
    # Eliminar caracteres no alfanuméricos excepto espacios
    normalized = re.sub(r"[^\w\s]", " ", normalized)
    # Colapsar espacios múltiples
    normalized = re.sub(r"\s+", " ", normalized).strip()
    return normalized
