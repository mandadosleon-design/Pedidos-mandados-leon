# Pedidos y Mandados

Sitio público de solicitudes para clientes y panel privado de administración.

## Requisitos
- Node.js 20 o superior
- Ejecutar `npm install` y `npm start`

## Variables privadas requeridas
- `SESSION_SECRET`: secreto aleatorio largo
- `ADMIN_USERNAME`: usuario del administrador
- `ADMIN_PASSWORD_HASH`: hash bcrypt de la contraseña
- `WHATSAPP_NUMBER`: número internacional, por defecto 50558259705
- `NODE_ENV=production`

La base SQLite y las sesiones se guardan en `data/`; en Railway se debe montar un volumen persistente en `/app/data`. No subir contraseñas ni archivos .env al repositorio.

El formulario público registra solicitudes y permite continuarlas por WhatsApp. El panel `/admin.html` está protegido por autenticación.
