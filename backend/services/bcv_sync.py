import os
from loguru import logger
from typing import Optional

def sync_bcv_rate_to_supabase(supabase, bcv_rate: Optional[float]) -> bool:
    """
    Actualiza la tabla `system_settings` en Supabase con la nueva tasa de cambio
    oficial obtenida del BCV. La tabla system_settings solo debría tener 1 fila.
    
    Args:
        supabase: Cliente de Supabase autenticado con el Service Role Key.
        bcv_rate: La tasa en Bs/USD como float. Si es None o <= 0, aborta.
    
    Returns:
        True si fue exitoso, False si falló.
    """
    if not bcv_rate or bcv_rate <= 0:
        logger.error("No se proveió una tasa válida (None o <= 0). Abortando guardado en Base de Datos.")
        return False
        
    try:
        # Extraemos la única fila (solo debería haber 1 configuración global)
        response = supabase.table('system_settings').select('id').limit(1).execute()
        
        if not response.data:
            # Si por algún motivo la base de datos está vacía, creamos la fila inicial
            logger.warning("No hay filas en system_settings. Insertando fila base...")
            insert_resp = supabase.table('system_settings').insert({
                'bcv_usd_rate': bcv_rate
            }).execute()
            
            # Verificamos que se insertó sin errores ocultos
            if hasattr(insert_resp, 'error') and insert_resp.error:
                 raise Exception(str(insert_resp.error))
        else:
            # Hay una fila, la actualizamos usando su ID
            settings_id = response.data[0]['id']
            logger.info(f"Actualizando tasa en system_settings (ID: {settings_id}) a Bs. {bcv_rate}")
            update_resp = supabase.table('system_settings').update({
                'bcv_usd_rate': bcv_rate,
                'updated_at': 'now()' # Postgres function
            }).eq('id', settings_id).execute()
            
            # Verificamos errores ocultos 
            if hasattr(update_resp, 'error') and update_resp.error:
                 raise Exception(str(update_resp.error))
                 
        logger.success("✔ Tasa BCV sincronizada a la base de datos exitosamente.")
        return True
        
    except Exception as e:
        logger.error(f"Error sincronizando tasa BCV a Supabase: {e}")
        return False
