create table tarjeta_movimientos (
  id uuid primary key default gen_random_uuid(),
  cartera_id uuid not null references carteras (id) on delete cascade,
  tipo text not null check (tipo in ('saldo', 'compra', 'pago')),
  concepto text not null,
  categoria text,
  valor bigint not null check (valor <> 0 and (tipo = 'saldo' or valor > 0)),
  fecha date not null default current_date,
  creado_por uuid not null default auth.uid(),
  creado_en timestamptz not null default now()
);
alter table tarjeta_movimientos enable row level security;
create policy tarjeta_ver on tarjeta_movimientos for select using (puede_cartera(cartera_id));
create policy tarjeta_crear on tarjeta_movimientos for insert with check (puede_cartera(cartera_id) and creado_por = auth.uid());
create policy tarjeta_borrar on tarjeta_movimientos for delete using (puede_cartera(cartera_id) and tipo <> 'pago');
grant select, insert, delete on tarjeta_movimientos to authenticated;

-- El pago descuenta la cartera y baja la deuda en una sola operación.
create function pagar_tarjeta(p_cartera uuid, p_valor bigint, p_fecha date) returns void
language plpgsql security invoker set search_path = public as $$
declare v_deuda bigint;
begin
  perform pg_advisory_xact_lock(hashtext(p_cartera::text));
  select coalesce(sum(case when tipo = 'pago' then -valor else valor end), 0)
    into v_deuda from tarjeta_movimientos where cartera_id = p_cartera;
  if p_valor > v_deuda then raise exception 'El pago supera la deuda de la tarjeta'; end if;
  insert into movimientos (cartera_id, tipo, concepto, categoria, valor, fecha, quincena)
  values (p_cartera, 'pago', 'Pago de tarjeta de crédito', 'Tarjeta de crédito', p_valor, p_fecha,
    case when extract(day from p_fecha) <= 15 then 1 else 2 end);
  insert into tarjeta_movimientos (cartera_id, tipo, concepto, valor, fecha)
  values (p_cartera, 'pago', 'Pago de tarjeta', p_valor, p_fecha);
end $$;
grant execute on function pagar_tarjeta(uuid, bigint, date) to authenticated;
