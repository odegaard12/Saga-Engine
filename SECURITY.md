# Política de seguridad

## Informar de una vulnerabilidad

Si encuentras un fallo de seguridad, no publiques los detalles completos de inmediato. Avisa antes en privado al
mantenedor por un canal privado (por ejemplo, un aviso de seguridad privado de GitHub) para que se pueda revisar y arreglar
antes de hacerlo público.

Conviene incluir:

- la versión (la de `/api/version`) o el commit afectado;
- una descripción clara del fallo;
- los pasos para reproducirlo;
- el impacto esperado;
- una propuesta de arreglo, si la tienes.

No incluyas en una issue pública secretos, contraseñas, tokens, datos reales de una misión, coordenadas privadas ni
datos personales.

## Alcance

Las partes más sensibles:

- la entrada al panel y el restablecimiento de su contraseña (bloqueos por dispositivo y por IP, sesión que se renueva
  con el uso, `ADMIN_RESET`);
- la clave de misión, los PIN y las sesiones de jugador;
- lo que la API pública deja ver (lista de jugadores, fotos, teselas de la zona);
- la validación de los nodos y de los avances;
- la configuración del despliegue (proxy, HTTPS, variables de entorno).

Cómo funciona cada una, y qué comprueba el servidor por su cuenta y qué no, está en
[docs/seguridad.md](docs/seguridad.md). Lo relativo a datos personales, en [docs/privacidad.md](docs/privacidad.md).

## Antes de abrir o aceptar un PR

Comprueba que no incluye:

- contraseñas, tokens, cookies ni secretos reales;
- ficheros `.env` ni de configuración local;
- datos de una misión real, coordenadas privadas ni copias de seguridad;
- `admin_auth.json`, `gamestate.json`, `positions.json` ni bases SQLite;
- direcciones de red reales más allá de ejemplos genéricos;
- correos, teléfonos ni datos de participantes;
- carpetas de copias locales como `_backups/`.

Los ejemplos públicos deben ser genéricos. Los datos reales viven fuera del repositorio, en la carpeta de
`SAGA_DATA_DIR`. `python scripts/check_repo_privacy.py` comprueba buena parte de esto.
