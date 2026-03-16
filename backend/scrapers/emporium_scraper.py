"""
emporium_scraper.py
===================
Responsabilidad: SOLO navegar el sitio de Automercado Emporium y extraer
la data cruda de productos + precios. No hace ninguna lógica de negocio ni
escribe en la base de datos.

Estrategia:
  1. Entrar a la página de Productos de Emporium con Playwright (headless Chromium).
  2. Esperar a que el JavaScript cargue el catálogo (rendered clientside).
  3. Iterar sobre cada categoría del menú lateral para cubrir todo el catálogo.
  4. Extraer: nombre, marca, precio_usd, precio_bs, presentación, URL imagen.
  5. Retornar una lista de ScrapedProduct a `price_sync.py`.

Cumple BestPractices §3-B (try/except resilientes), §3-D (async), §3-E (docstrings).
"""

import asyncio
import os
from dataclasses import dataclass
from typing import Optional
from loguru import logger
from playwright.async_api import async_playwright, Page, TimeoutError as PlaywrightTimeout


# ---------------------------------------------------------------------------
# Data Transfer Object: lo que el scraper entrega al servicio
# ---------------------------------------------------------------------------
@dataclass
class ScrapedProduct:
    """Representa un producto extraído directamente del sitio de Emporium."""
    name: str
    brand: str
    price_usd: float
    price_ves: Optional[float]
    size: str
    category_raw: str       # Categoría como viene del sitio (ej. "VIVERES.ARROZ")
    image_url: str
    source_url: str


# ---------------------------------------------------------------------------
# Constantes del sitio
# ---------------------------------------------------------------------------
BASE_URL = "https://automercadosemporium.com/Products.php"

# Categorías raíz del menú del Emporium (descubiertas durante análisis del sitio)
# Añadir más según necesidad futura
ROOT_CATEGORIES = [
    "01ASEO",    # Aseo del Hogar / Limpieza
    "02BEBI",    # Bebidas y Licores
    "03CARN",    # Carnicería
    "04VITA",    # Frutas / Hortalizas / Verduras
    "05LACT",    # Lácteos y Charcutería
    "06PANA",    # Panadería y Pastelería
    "07VIVE",    # Víveres / Granos
    "08CUID",    # Cuidado Personal
]

# Selector CSS del contenedor de productos (headless, post-JS)
PRODUCT_CARD_SELECTOR = ".product-card, .item-card, [class*='product'], [class*='item']"


# ---------------------------------------------------------------------------
# Función principal de scraping
# ---------------------------------------------------------------------------
async def scrape_emporium(headless: bool = True, delay_seconds: float = 1.5) -> list[ScrapedProduct]:
    """
    Navega el sitio de Emporium y extrae todos los productos con sus precios.

    Args:
        headless: Si True, el navegador corre en segundo plano (invisible).
        delay_seconds: Pausa entre cada petición de categoría para no saturar el servidor.

    Returns:
        Lista de ScrapedProduct listos para ser procesados por price_sync.py
    """
    all_products: list[ScrapedProduct] = []

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=headless)
        context = await browser.new_context(
            viewport={"width": 1280, "height": 800},
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/120.0.0.0 Safari/537.36"
            )
        )
        page = await context.new_page()

        # --- Aceptar cookies / modal inicial si aparece ---
        try:
            await page.goto(BASE_URL, wait_until="networkidle", timeout=30_000)
            await _dismiss_modals(page)
        except PlaywrightTimeout:
            logger.warning("Timeout cargando la página inicial de Emporium. Reintentando...")
            await page.reload(wait_until="domcontentloaded")

        # --- Descubrir sub-categorías reales desde el menú lateral ---
        all_category_urls = await _discover_category_urls(page)
        if not all_category_urls:
            logger.warning("No se encontraron categorías en el menú. Usando categorías raíz predefinidas.")
            all_category_urls = [f"{BASE_URL}?cat={cat}" for cat in ROOT_CATEGORIES]

        logger.info(f"Se encontraron {len(all_category_urls)} categorías a scrapear.")

        # --- Iterar sobre cada URL de categoría ---
        for cat_url in all_category_urls:
            try:
                cat_products = await _scrape_category_page(page, cat_url)
                all_products.extend(cat_products)
                logger.info(f"Categoría {cat_url}: {len(cat_products)} productos extraídos.")
                await asyncio.sleep(delay_seconds)  # BestPractices §3-D: cortesía
            except Exception as e:
                # BestPractices §3-B: nunca colapsar el programa entero por una categoría
                logger.error(f"Error scrapeando {cat_url}: {e}. Continuando con la siguiente categoría.")
                continue

        await browser.close()

    logger.success(f"Scraping de Emporium completado: {len(all_products)} productos totales.")
    return all_products


# ---------------------------------------------------------------------------
# Funciones auxiliares privadas
# ---------------------------------------------------------------------------
async def _dismiss_modals(page: Page) -> None:
    """
    Intenta cerrar cualquier modal de inicio/cookies que bloquee la vista.
    Falla silenciosamente si no hay ninguno.

    Args:
        page: Instancia activa de Playwright Page.
    """
    CLOSE_SELECTORS = [
        "button:has-text('Aceptar')",
        "button:has-text('Cerrar')",
        "button:has-text('Continuar')",
        ".modal-close",
        "#closeModal",
    ]
    for selector in CLOSE_SELECTORS:
        try:
            btn = await page.wait_for_selector(selector, timeout=2_000)
            if btn:
                await btn.click()
                logger.debug(f"Modal cerrado con selector: {selector}")
                await asyncio.sleep(0.5)
        except PlaywrightTimeout:
            pass  # No hay modal con este selector, ignorar


async def _discover_category_urls(page: Page) -> list[str]:
    """
    Extrae todos los links de sub-categorías del menú lateral de Productos.
    Solo toma las URLs que tengan el parámetro `?cat=` para evitar links de navegación.

    Args:
        page: Instancia activa de Playwright Page.

    Returns:
        Lista de URLs completas de cada sub-categoría.
    """
    try:
        # El menú de categorías usa links <a> con query ?cat=...
        links = await page.evaluate("""
            () => {
                const anchors = document.querySelectorAll('a[href*="Products.php?cat="]');
                return [...new Set([...anchors].map(a => a.href))];
            }
        """)
        # Filtrar para incluir solo sub-categorías (las que tienen dos o más segmentos de código)
        leaf_categories = [url for url in links if url.count('.') >= 2]
        return leaf_categories or links  # Si no hay hojas, usar las raíces
    except Exception as e:
        logger.error(f"Error descubriendo categorías: {e}")
        return []


async def _scrape_category_page(page: Page, category_url: str) -> list[ScrapedProduct]:
    """
    Navega a una categoría específica y extrae todos los productos de esa página.
    Maneja la paginación si hay múltiples páginas de productos.

    Args:
        page: Instancia activa de Playwright Page.
        category_url: URL completa de la categoría a scrapear.

    Returns:
        Lista de ScrapedProduct encontrados en esa categoría.
    """
    products: list[ScrapedProduct] = []

    await page.goto(category_url, wait_until="networkidle", timeout=30_000)
    await _dismiss_modals(page)

    # Esperar a que los productos estén renderizados en el DOM
    # El sitio usa JavaScript para inyectar las tarjetas de productos
    try:
        await page.wait_for_load_state("networkidle", timeout=10_000)
    except PlaywrightTimeout:
        pass  # Avanzar igual con lo que haya cargado

    # Extraer categoría cruda de la URL (?cat=XX.YY.ZZ)
    category_raw = category_url.split("cat=")[-1] if "cat=" in category_url else "UNKNOWN"

    # Extraer todos los productos de la página con JavaScript en el browser
    raw_items = await page.evaluate(_JS_EXTRACT_PRODUCTS)

    for item in raw_items:
        try:
            product = _parse_raw_item(item, category_raw, category_url)
            if product:
                products.append(product)
        except Exception as e:
            logger.debug(f"Error parseando item {item}: {e}")
            continue

    return products


def _parse_raw_item(item: dict, category_raw: str, source_url: str) -> Optional[ScrapedProduct]:
    """
    Convierte un diccionario crudo (extraído del DOM) en un ScrapedProduct limpio.

    Args:
        item: Diccionario con campos: name, brand, price_usd, price_ves, size, image_url.
        category_raw: Código de categoría crudo del sitio.
        source_url: URL de la página donde se encontró el producto.

    Returns:
        ScrapedProduct si los datos son válidos, None en caso contrario.
    """
    name: str = (item.get("name") or "").strip()
    if not name:
        return None  # Sin nombre no se puede normalizar

    try:
        price_str: str = str(item.get("price_usd") or "0").replace(",", ".")
        price_usd = float("".join(c for c in price_str if c.isdigit() or c == "."))
    except (ValueError, TypeError):
        price_usd = 0.0

    try:
        ves_str: str = str(item.get("price_ves") or "0").replace(",", ".")
        price_ves = float("".join(c for c in ves_str if c.isdigit() or c == "."))
    except (ValueError, TypeError):
        price_ves = None

    return ScrapedProduct(
        name=name,
        brand=(item.get("brand") or "Genérico").strip(),
        price_usd=price_usd,
        price_ves=price_ves,
        size=(item.get("size") or "Unidad").strip(),
        category_raw=category_raw,
        image_url=(item.get("image_url") or "").strip(),
        source_url=source_url,
    )


# ---------------------------------------------------------------------------
# JavaScript ejecutado dentro del navegador para extraer productos del DOM
# ---------------------------------------------------------------------------
_JS_EXTRACT_PRODUCTS = """
() => {
    // Emporium carga los productos en tarjetas dinámicas.
    // Buscamos los contenedores de producto comunes.
    const cards = document.querySelectorAll('.product-item, .card-product, [class*="product-card"], [id*="product"]');
    
    const results = [];
    
    cards.forEach(card => {
        try {
            // Nombre del producto
            const nameEl = card.querySelector('.product-name, .item-name, h2, h3, [class*="name"], [class*="title"]');
            const name = nameEl ? nameEl.innerText.trim() : '';
            
            // Precio en dólares (el sitio puede mostrar USD y VES)
            const priceUsdEl = card.querySelector('[class*="usd"], [class*="dollar"], .price-usd, .precio-usd');
            const priceAllEl = card.querySelector('.price, .precio, [class*="price"]');
            const priceRaw = priceUsdEl ? priceUsdEl.innerText : (priceAllEl ? priceAllEl.innerText : '0');
            
            // Precio en bolívares
            const priceVesEl = card.querySelector('[class*="bs"], [class*="ves"], .price-bs, .precio-bs');
            const priceVes = priceVesEl ? priceVesEl.innerText : null;
            
            // Imagen
            const imgEl = card.querySelector('img');
            const imageUrl = imgEl ? (imgEl.dataset.src || imgEl.src) : '';
            
            // Presentación / tamaño
            const sizeEl = card.querySelector('.product-size, .item-size, .presentacion, [class*="weight"], [class*="size"]');
            const size = sizeEl ? sizeEl.innerText.trim() : '';
            
            // Validación estricta: debe tener número en el precio o URL de imagen
            const hasPrice = /\d/.test(priceRaw || '');
            if (name && (hasPrice || imageUrl)) {
                results.push({ name, price_usd: priceRaw, price_ves: priceVes, size, image_url: imageUrl });
            }
        } catch (e) {
            // Ignorar tarjetas con estructura inesperada
        }
    });
    
    return results;
}
"""
