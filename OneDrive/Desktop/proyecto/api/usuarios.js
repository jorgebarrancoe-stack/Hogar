// User administration. Only the household admin can call it.
// Needs the service-role key, which is why this is the one piece of server code in the project.
import { adminClient, emailDe, claveTemporal, normalizarUsuario, MAX_USUARIOS } from './_supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  try {
    const sb = adminClient();

    // 1. Who is calling? Validate the session token and require an active admin.
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    const { data: sesion } = await sb.auth.getUser(token);
    if (!sesion?.user) return res.status(401).json({ error: 'Tu sesión venció. Entra de nuevo.' });

    const { data: yo } = await sb.from('miembros').select('hogar_id, rol, activo').eq('user_id', sesion.user.id).single();
    if (!yo?.activo || yo.rol !== 'admin') {
      return res.status(403).json({ error: 'Solo el administrador puede hacer esto' });
    }

    const { accion, usuario, nombre, user_id } = req.body || {};
    const activos = async () => {
      const { count } = await sb.from('miembros').select('user_id', { count: 'exact', head: true })
        .eq('hogar_id', yo.hogar_id).eq('activo', true);
      return count || 0;
    };
    // Target members must belong to the admin's own household.
    const objetivo = async () => {
      const { data } = await sb.from('miembros').select('user_id, rol, activo').eq('user_id', user_id).eq('hogar_id', yo.hogar_id).single();
      if (!data) throw new Error('Usuario no encontrado');
      return data;
    };

    if (accion === 'crear') {
      const login = normalizarUsuario(usuario);
      if (!String(nombre || '').trim()) throw new Error('Escribe el nombre de la persona');
      if ((await activos()) >= MAX_USUARIOS) throw new Error(`El hogar ya tiene ${MAX_USUARIOS} usuarios`);

      const clave = claveTemporal();
      const { data: creado, error: e1 } = await sb.auth.admin.createUser({
        email: emailDe(login), password: clave, email_confirm: true,
      });
      if (e1) throw new Error(/already|registered/i.test(e1.message) ? 'Ese usuario ya existe' : e1.message);

      const uid = creado.user.id;
      const { error: e2 } = await sb.from('miembros').insert({
        user_id: uid, hogar_id: yo.hogar_id, usuario: login, nombre: String(nombre).trim(), rol: 'miembro',
      });
      const { error: e3 } = e2 ? { error: null } : await sb.from('carteras').insert({
        hogar_id: yo.hogar_id, tipo: 'personal', nombre: `Cartera de ${String(nombre).trim()}`, owner_id: uid,
      });
      if (e2 || e3) {
        await sb.auth.admin.deleteUser(uid); // roll back so nothing is left half-created
        throw new Error('No se pudo crear el usuario. Intenta con otro nombre de usuario.');
      }
      return res.status(200).json({ usuario: login, clave });
    }

    if (accion === 'restablecer') {
      await objetivo();
      const clave = claveTemporal();
      const { error } = await sb.auth.admin.updateUserById(user_id, { password: clave });
      if (error) throw new Error(error.message);
      await sb.from('miembros').update({ debe_cambiar_clave: true }).eq('user_id', user_id);
      return res.status(200).json({ clave });
    }

    if (accion === 'desactivar') {
      const t = await objetivo();
      if (t.rol === 'admin') throw new Error('No se puede desactivar al administrador');
      await sb.from('miembros').update({ activo: false }).eq('user_id', user_id);
      await sb.auth.admin.updateUserById(user_id, { ban_duration: '876000h' });
      return res.status(200).json({ ok: true });
    }

    if (accion === 'activar') {
      await objetivo();
      if ((await activos()) >= MAX_USUARIOS) throw new Error(`El hogar ya tiene ${MAX_USUARIOS} usuarios activos`);
      await sb.auth.admin.updateUserById(user_id, { ban_duration: 'none' });
      await sb.from('miembros').update({ activo: true }).eq('user_id', user_id);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Acción no válida' });
  } catch (e) {
    return res.status(400).json({ error: e.message || 'Ocurrió un error' });
  }
}
