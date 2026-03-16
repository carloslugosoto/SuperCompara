"""
run_scraper.py
==============
Punto de entrada principal del backend de SuperCompara.
Orquesta los scrapers y el servicio de sincronización de precios.

Uso:
    # Desde la carpeta backend/
    python run_scraper.py

    # Scraping de prueba visible (headless=False para ver el navegador):
    python run_scraper.py --visible

Cron (Linux/Mac) diario a las 3:00 AM:
    0 3 * * * /path/to/venv/bin/python /path/to/backend/run_scraper.py >> /var/log/supercompara.log 2>&1
"""

import asyncio
import argparse
import os
import sys
from loguru import logger
from dotenv import load_dotenv
from supabase import create_client

from scrapers.emporium_scraper import scrape_emporium
from scrapers.bcv_scraper import scrape_bcv_usd_rate
from services.price_sync import sync_prices_to_supabase
from services.bcv_sync import sync_bcv_rate_to_supabase


# ---------------------------------------------------------------------------
# Configurar loguru: salida en consola + archivo rotativo
# ---------------------------------------------------------------------------
logger.remove()  # Eliminar handler por defecto
logger.add(
    sys.stderr,
    level="INFO",
    format="<green>{time:HH:mm:ss}</green> | <level>{level: <8}</level> | <cyan>{message}</cyan>"
)
logger.add(
    "logs/scraper_{time:YYYY-MM-DD}.log",
    level="DEBUG",
    rotation="1 day",   # Un archivo por día
    retention="7 days", # Conservar log de los últimos 7 días
    compression="zip",
)


# ---------------------------------------------------------------------------
# Función orquestadora principal
# ---------------------------------------------------------------------------
async def run_all_scrapers(headless: bool = True) -> None:
    """
    Orquesta la ejecución de todos los scrapers habilitados y sincroniza
    los resultados con la base de datos de Supabase.

    Args:
        headless: Si True, los navegadores corren en segundo plano.
    """
    # 1. Cargar variables de entorno (.env)
    load_dotenv()

    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_SERVICE_KEY")
    emporium_id = os.getenv("EMPORIUM_SUPERMARKET_ID")
    delay = float(os.getenv("REQUEST_DELAY_SECONDS", "1.5"))

    if not supabase_url or not supabase_key:
        logger.critical("Faltan SUPABASE_URL o SUPABASE_SERVICE_KEY en el .env. Abortando.")
        sys.exit(1)

    if not emporium_id:
        logger.critical("Falta EMPORIUM_SUPERMARKET_ID en el .env. Abortando.")
        sys.exit(1)

    # 2. Inicializar cliente de Supabase (Service Role para escrituras backend)
    supabase = create_client(supabase_url, supabase_key)
    logger.info("Conectado a Supabase exitosamente.")

    # -----------------------------------------------------------------------
    # 3. BCV — Extracción y sincronización de Tasa de Cambio
    # -----------------------------------------------------------------------
    logger.info("============================================================")
    logger.info("🏦  Iniciando scraper: TASA OFICIAL BCV")
    logger.info("============================================================")
    
    try:
        bcv_rate = await scrape_bcv_usd_rate(headless=headless)
        if bcv_rate:
            sync_bcv_rate_to_supabase(supabase, bcv_rate)
        else:
            logger.warning("No se pudo obtener la tasa del BCV. Se mantendrá la anterior.")
    except Exception as e:
        logger.error(f"Scraper del BCV falló con error no controlado: {e}")

    # -----------------------------------------------------------------------
    # 4. EMPORIUM — Scraping y sincronización
    # -----------------------------------------------------------------------
    logger.info("============================================================")
    logger.info("🛒  Iniciando scraper: AUTOMERCADO EMPORIUM")
    logger.info("============================================================")

    try:
        emporium_products = await scrape_emporium(headless=headless, delay_seconds=delay)

        if not emporium_products:
            logger.warning("El scraper del Emporium no devolvió productos. Verificar selectores CSS.")
        else:
            await sync_prices_to_supabase(emporium_products, emporium_id, supabase)
    except Exception as e:
        # BestPractices §3-B: loggear y continuar (otros scrapers pueden ser añadidos aquí)
        logger.error(f"Scraper de Emporium falló con error no controlado: {e}")

    # -----------------------------------------------------------------------
    # Futuros scrapers se añadirían aquí:
    # await scrape_rio(); await sync_prices_to_supabase(rio_products, RIO_ID, supabase)
    # await scrape_paramo(); ...
    # -----------------------------------------------------------------------

    logger.info("✅ Proceso de actualización de precios finalizado.")


# ---------------------------------------------------------------------------
# Entrypoint
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SuperCompara — Motor de scraping de precios")
    parser.add_argument(
        "--visible",
        action="store_true",
        help="Ejecutar el navegador en modo visible (no headless). Útil para debug."
    )
    args = parser.parse_args()

    headless_mode = not args.visible
    if not headless_mode:
        logger.warning("Modo VISIBLE activado. El navegador será visible en pantalla.")

    asyncio.run(run_all_scrapers(headless=headless_mode))
