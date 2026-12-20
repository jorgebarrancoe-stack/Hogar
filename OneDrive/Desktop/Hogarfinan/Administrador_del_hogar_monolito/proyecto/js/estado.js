// Shared session state: who is logged in and which wallet is selected.
export const ctx = {
  perfil: null,   // { user_id, nombre, rol, hogares: { nombre } }
  carteras: [],   // wallets this user can see
  cartera: null,  // the selected wallet { id, tipo, nombre }
};
