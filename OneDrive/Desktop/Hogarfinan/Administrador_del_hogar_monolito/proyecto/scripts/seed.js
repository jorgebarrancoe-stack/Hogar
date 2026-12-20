// One-time setup: creates the household, its wallet and the first users.
// Usage: npm run seed   (reads .env; passwords are never stored in the repository)
import { adminClient, emailDe, claveTemporal } from '../api/_supabase.js';

const sb = adminClient();

const USUARIOS = [
  { usuario: 'casa', nombre: 'Casa', rol: 'admin', env: 'SEED_PASSWORD_CASA' },
  { usuario: 'milena', nombre: 'Milena', rol: 'miembro', env: 'SEED_PASSWORD_MILENA' },
  { usuario: 'papu', nombre: 'Papu', rol: 'miembro', env: 'SEED_PASSWORD_PAPU' },
];

const { count } = await sb.from('hogares').select('id', { count: 'exact', head: true });
if (count) {
  console.log('Ya existe un hogar. No se creó nada para evitar duplicados.');
  process.exit(0);
}

const { data: hogar, error: eh } = await sb.from('hogares').insert({ nombre: 'Mi hogar' }).select().single();
if (eh) throw eh;

// The household wallet is owned by "casa" (the admin) and shared with everyone.
const { error: ec } = await sb.from('carteras').insert({ hogar_id: hogar.id, tipo: 'hogar', nombre: 'Cartera del hogar' });
if (ec) throw ec;

const generadas = [];
for (const u of USUARIOS) {
  const dada = (process.env[u.env] || '').trim();
  const clave = dada || claveTemporal();
  const { data: creado, error } = await sb.auth.admin.createUser({
    email: emailDe(u.usuario), password: clave, email_confirm: true,
  });
  if (error) throw new Error(`${u.usuario}: ${error.message}`);

  const uid = creado.user.id;
  const { error: em } = await sb.from('miembros').insert({
    user_id: uid, hogar_id: hogar.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, debe_cambiar_clave: true,
  });
  if (em) throw em;

  // Members get a private personal wallet; "casa" works with the household wallet.
  if (u.rol !== 'admin') {
    const { error: ep } = await sb.from('carteras').insert({
      hogar_id: hogar.id, tipo: 'personal', nombre: `Cartera de ${u.nombre}`, owner_id: uid,
    });
    if (ep) throw ep;
  }
  if (!dada) generadas.push({ usuario: u.usuario, clave });
}

console.log('Hogar creado con los usuarios: ' + USUARIOS.map((u) => u.usuario).join(', '));
console.log('Cada persona debe elegir una contraseña nueva en su primer ingreso.');
if (generadas.length) {
  console.log('\nContraseñas temporales (se muestran una sola vez):');
  for (const g of generadas) console.log(`  ${g.usuario}: ${g.clave}`);
}
