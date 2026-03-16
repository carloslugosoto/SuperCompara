import asyncio
from typing import Optional
from loguru import logger
from playwright.async_api import async_playwright, TimeoutError as PlaywrightTimeout

async def scrape_bcv_usd_rate(headless: bool = True) -> Optional[float]:
    """
    Navega al portal oficial del Banco Central de Venezuela (BCV) y extrae
    la tasa de cambio oficial del Dólar (USD).
    
    Args:
        headless: Si True, ejecuta Chromium en segundo plano.
        
    Returns:
        float de la tasa si es exitoso, None si falla.
    """
    bcv_url = "https://www.bcv.org.ve/"
    
    async with async_playwright() as pw:
        # Se usa un User-Agent completo para evitar bloqueos antibot comunes del BCV
        browser = await pw.chromium.launch(headless=headless)
        context = await browser.new_context(
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            viewport={"width": 1280, "height": 800}
        )
        page = await context.new_page()

        try:
            logger.info("Conectando al portal del Banco Central de Venezuela...")
            await page.goto(bcv_url, wait_until="domcontentloaded", timeout=45_000)
            
            # El div que contiene la tasa del dólar tiene el id "dolar"
            dolar_div = page.locator("#dolar")
            await dolar_div.wait_for(state="visible", timeout=15_000)
            
            # El texto de la tasa está en un <strong> dentro del div
            text_value = await dolar_div.locator("strong").inner_text()
            
            # Limpiar la data: suele venir como " 36,50340000 "
            clean_str = text_value.strip().replace(",", ".")
            rate = float(clean_str)
            
            logger.success(f"Tasa BCV extraída exitosamente: Bs. {rate:.2f}/USD")
            return rate
            
        except PlaywrightTimeout:
            logger.error("Timeout intentando cargar la página del BCV o el elemento del dólar.")
            return None
        except Exception as e:
            logger.error(f"Error inesperado scrapeando el BCV: {e}")
            return None
        finally:
            await browser.close()
