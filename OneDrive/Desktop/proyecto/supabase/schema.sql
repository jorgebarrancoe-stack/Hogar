-- Household Finance Manager: Supabase / Postgres schema
-- Run once in the Supabase SQL editor. All money is stored as integer COP (no decimals).

-- ---------------------------------------------------------------------------
-- Households, members and wallets
-- ---------------------------------------------------------------------------
create table hogares (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  creado_en timestamptz not null default now()
);

create table miembros (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hogar_id uuid not null references hogares (id) on delete cascade,
  usuario text not null unique,                       -- login name, always lowercase
  nombre text not null,
  rol text not null check (rol in ('admin', 'miembro')),
  activo boolean not null default true,
  debe_cambiar_clave boolean not null default true,   -- forces a new password on first login
  creado_en timestamptz not null default now()
);
create unique index miembros_un_admin on miembros (hogar_id) where rol = 'admin';

-- A wallet ("cartera") is either the shared household one or a private personal one.
create table carteras (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references hogares (id) on delete cascade,
  tipo text not null check (tipo in ('hogar', 'personal')),
  nombre text not null,
  owner_id uuid references auth.users (id) on delete cascade,
  check ((tipo = 'hogar' and owner_id is null) or (tipo = 'personal' and owner_id is not null))
);
create unique index carteras_una_hogar on carteras (hogar_id) where tipo = 'hogar';
create unique index carteras_una_personal on carteras (owner_id) where tipo = 'personal';

-- ---------------------------------------------------------------------------
-- Access helpers used by the RLS policies
-- ---------------------------------------------------------------------------
create function mi_hogar() returns uuid
language sql stable security definer set search_path = public as $$
  select hogar_id from miembros where user_id = auth.uid() and activo
$$;

create function soy_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from miembros where user_id = auth.uid() and activo and rol = 'admin')
$$;

-- True when the current user may see/use the wallet: the household wallet, or their own personal one.
create function puede_cartera(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from carteras
    where id = c and hogar_id = mi_hogar() and (tipo = 'hogar' or owner_id = auth.uid())
  )
$$;

-- ---------------------------------------------------------------------------
-- Protected money is tracked separately and deducted from the wallet ledger
-- ---------------------------------------------------------------------------
create table protegido_aportes (
  id uuid primary key default gen_random_uuid(),
  cartera_id uuid not null references carteras (id) on delete cascade,
  tipo text not null default 'aporte' check (tipo in ('aporte', 'retiro')),
  valor bigint not null check (valor > 0),
  fecha date not null default current_date,
  descripcion text,
  es_inicial boolean not null default false,
  creado_por uuid not null default auth.uid(),
  creado_en timestamptz not null default now()
);
create unique index protegido_un_inicial on protegido_aportes (cartera_id) where es_inicial;

-- ---------------------------------------------------------------------------
-- Expenses: templates (recurring / one-off) and monthly snapshots
-- ---------------------------------------------------------------------------
create table gastos (
  id uuid primary key default gen_random_uuid(),
  cartera_id uuid not null references carteras (id) on delete cascade,
  nombre text not null,
  categoria text not null,
  tipo text not null check (tipo in ('recurrente', 'unico')),
  valor bigint not null check (valor > 0),            -- monthly value, or total for a one-off payment
  dia_limite smallint check (dia_limite between 1 and 31),
  fecha_limite date,
  pct_q1 smallint not null default 50 check (pct_q1 between 0 and 100),
  quincenas smallint check (quincenas is null or quincenas between 1 and 24),
  descripcion text,
  activo boolean not null default true,
  creado_por uuid not null default auth.uid(),
  creado_en timestamptz not null default now(),
  check ((tipo = 'recurrente' and dia_limite is not null) or (tipo = 'unico' and fecha_limite is not null))
);

-- Split an amount between the two fortnights; the leftover peso goes to the second one,
-- so the two parts always add up exactly.
create function repartir(p_valor bigint, p_pct_q1 int, out q1 bigint, out q2 bigint)
language sql immutable as $$
  select (p_valor * p_pct_q1) / 100, p_valor - (p_valor * p_pct_q1) / 100
$$;

-- A snapshot per month: later edits to the template never change past months.
create table gastos_mes (
  id uuid primary key default gen_random_uuid(),
  gasto_id uuid references gastos (id) on delete set null,
  cartera_id uuid not null references carteras (id) on delete cascade,
  mes date not null check (mes = date_trunc('month', mes)::date),
  nombre text not null,
  categoria text not null,
  valor bigint not null check (valor > 0),
  valor_q1 bigint not null check (valor_q1 >= 0),
  valor_q2 bigint not null check (valor_q2 >= 0),
  fecha_limite date,
  descripcion text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'reservado', 'pagado')),
  fecha_pago date,
  extraordinario boolean not null default false,
  creado_en timestamptz not null default now(),
  check (valor_q1 + valor_q2 = valor)                  -- the fortnights must always match the total
);
create unique index gastos_mes_un_mes on gastos_mes (gasto_id, mes) where gasto_id is not null;

-- ---------------------------------------------------------------------------
-- Income and the movement ledger
-- ---------------------------------------------------------------------------
create table ingresos (
  id uuid primary key default gen_random_uuid(),
  cartera_id uuid not null references carteras (id) on delete cascade,
  concepto text not null,
  valor bigint not null check (valor > 0),
  fecha date not null default current_date,
  quincena smallint not null check (quincena in (1, 2)),
  descripcion text,
  creado_por uuid not null default auth.uid(),
  creado_en timestamptz not null default now()
);

-- Every change to a wallet is a row here. Balances are always derived from this table.
create table movimientos (
  id uuid primary key default gen_random_uuid(),
  cartera_id uuid not null references carteras (id) on delete cascade,
  tipo text not null check (tipo in ('ingreso', 'reserva', 'liberacion', 'pago', 'gasto_extra', 'ajuste')),
  concepto text not null,
  categoria text,
  valor bigint not null,
  fecha date not null default current_date,
  quincena smallint check (quincena in (1, 2)),
  descripcion text,
  gasto_mes_id uuid references gastos_mes (id) on delete set null,
  ingreso_id uuid unique references ingresos (id) on delete set null,
  protegido_aporte_id uuid unique references protegido_aportes (id) on delete restrict,
  creado_por uuid not null default auth.uid(),
  creado_en timestamptz not null default now(),
  check ((tipo = 'ajuste' and valor <> 0) or (tipo <> 'ajuste' and valor > 0))
);
create index movimientos_cartera_fecha on movimientos (cartera_id, fecha);
-- A fortnightly expense can be paid only once.
create unique index movimientos_un_pago on movimientos (gasto_mes_id) where tipo = 'pago';

create table reportes (
  id uuid primary key default gen_random_uuid(),
  cartera_id uuid not null references carteras (id) on delete cascade,
  periodo text not null check (periodo in ('semanal', 'quincenal', 'mensual')),
  desde date not null,
  hasta date not null,
  datos jsonb not null,                                -- frozen snapshot of the period
  creado_en timestamptz not null default now(),
  unique (cartera_id, periodo, desde)
);

-- ---------------------------------------------------------------------------
-- Balances (derived, never stored)
-- ---------------------------------------------------------------------------
create view v_saldos with (security_invoker = true) as
select
  c.id as cartera_id,
  coalesce(sum(case
    when m.tipo in ('ingreso', 'ajuste') then m.valor
    when m.tipo in ('pago', 'gasto_extra') then -m.valor
    else 0 end), 0)::bigint as saldo,
  coalesce(sum(case
    when m.tipo = 'reserva' then m.valor
    when m.tipo = 'liberacion' then -m.valor
    else 0 end), 0)::bigint as reservado
from carteras c
left join movimientos m on m.cartera_id = c.id
group by c.id;

-- ---------------------------------------------------------------------------
-- Business rules (triggers)
-- ---------------------------------------------------------------------------

-- Each income also writes its ledger movement.
create function ingreso_a_movimiento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into movimientos (cartera_id, tipo, concepto, valor, fecha, quincena, descripcion, ingreso_id, creado_por)
  values (new.cartera_id, 'ingreso', new.concepto, new.valor, new.fecha, new.quincena, new.descripcion, new.id, new.creado_por);
  return new;
end $$;
create trigger trg_ingreso after insert on ingresos
for each row execute function ingreso_a_movimiento();

-- Blocks involuntary negative balances and double payments.
create function validar_movimiento() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_saldo bigint; v_reservado bigint; v_reservado_gasto bigint := 0; v_libre bigint;
  v_gasto gastos_mes%rowtype; v_monto bigint;
begin
  perform pg_advisory_xact_lock(hashtext(new.cartera_id::text));
  -- Releasing a reservation: only what is actually reserved for that expense can be released.
  if new.tipo = 'liberacion' then
    if new.gasto_mes_id is null then raise exception 'La liberación debe ser de un gasto'; end if;
    select coalesce(sum(case when tipo = 'reserva' then valor when tipo = 'liberacion' then -valor else 0 end), 0)
      into v_reservado_gasto from movimientos where gasto_mes_id = new.gasto_mes_id;
    if new.valor > v_reservado_gasto then raise exception 'No hay tanto dinero reservado para este gasto'; end if;
    return new;
  end if;

  -- Only movements that take money out need checking (a negative adjustment also takes money out).
  if new.tipo not in ('reserva', 'pago', 'gasto_extra') and not (new.tipo = 'ajuste' and new.valor < 0) then
    return new;
  end if;
  v_monto := abs(new.valor);

  perform pg_advisory_xact_lock(hashtext(new.cartera_id::text));
  select saldo, reservado into v_saldo, v_reservado from v_saldos where cartera_id = new.cartera_id;

  if new.gasto_mes_id is not null then
    select * into v_gasto from gastos_mes where id = new.gasto_mes_id;
    if not found or v_gasto.cartera_id <> new.cartera_id then
      raise exception 'El gasto no pertenece a esta cartera';
    end if;
    select coalesce(sum(case when tipo = 'reserva' then valor when tipo = 'liberacion' then -valor else 0 end), 0)
      into v_reservado_gasto from movimientos where gasto_mes_id = new.gasto_mes_id;

    if new.tipo = 'pago' then
      if v_gasto.estado = 'pagado' then raise exception 'Este gasto ya fue pagado'; end if;
      if new.valor <> v_gasto.valor then raise exception 'El pago debe ser por el valor completo del gasto'; end if;
    elsif new.tipo = 'reserva' then
      if v_gasto.estado = 'pagado' then raise exception 'Este gasto ya fue pagado'; end if;
      if v_reservado_gasto + new.valor > v_gasto.valor then raise exception 'No se puede reservar más que el valor del gasto'; end if;
    end if;
  end if;

  -- Money already reserved for the very expense being paid is not "locked" for that payment.
  v_libre := v_saldo - (v_reservado - case when new.tipo = 'pago' then v_reservado_gasto else 0 end);
  if v_monto > v_libre then
    raise exception 'Dinero disponible insuficiente en la cartera';
  end if;
  return new;
end $$;
create trigger trg_validar_movimiento before insert on movimientos
for each row execute function validar_movimiento();

-- Protected money is moved out of the main wallet while remaining separately tracked.
create function aporte_protegido_a_movimiento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'aporte' then
    insert into movimientos (cartera_id, tipo, concepto, valor, fecha, quincena, descripcion, protegido_aporte_id, creado_por)
    values (
      new.cartera_id, 'ajuste', 'Dinero protegido', -new.valor, new.fecha,
      case when extract(day from new.fecha) <= 15 then 1 else 2 end,
      new.descripcion, new.id, new.creado_por
    );
  elsif (
    select coalesce(sum(case when tipo = 'aporte' then valor else -valor end), 0)
    from protegido_aportes where cartera_id = new.cartera_id
  ) < 0 then
    raise exception 'El retiro supera el dinero protegido disponible';
  end if;
  return new;
end $$;
create trigger trg_aporte_protegido_movimiento after insert on protegido_aportes
for each row execute function aporte_protegido_a_movimiento();

create function actualizar_aporte_protegido() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_saldo bigint; v_reservado bigint;
begin
  if new.tipo = 'aporte' then
    if new.valor > old.valor then
      select saldo, reservado into v_saldo, v_reservado from v_saldos where cartera_id = new.cartera_id;
      if new.valor - old.valor > v_saldo - v_reservado then
        raise exception 'Dinero disponible insuficiente en la cartera para aumentar el aporte';
      end if;
    end if;
    update movimientos
    set valor = -new.valor, fecha = new.fecha,
        quincena = case when extract(day from new.fecha) <= 15 then 1 else 2 end,
        descripcion = new.descripcion
    where protegido_aporte_id = new.id;
  elsif (
    select coalesce(sum(case when tipo = 'aporte' then valor else -valor end), 0)
    from protegido_aportes
    where cartera_id = new.cartera_id and id <> new.id
  ) < new.valor then
    raise exception 'El retiro supera el dinero protegido disponible';
  end if;
  return new;
end $$;
create trigger trg_actualizar_aporte_protegido after update of tipo, valor, fecha, descripcion on protegido_aportes
for each row execute function actualizar_aporte_protegido();

-- Keeps the expense state in sync and releases the reservation when it is paid.
create function actualizar_estado_gasto() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_reservado bigint; q record;
begin
  if new.gasto_mes_id is null then return new; end if;

  select coalesce(sum(case when tipo = 'reserva' then valor when tipo = 'liberacion' then -valor else 0 end), 0)
    into v_reservado from movimientos where gasto_mes_id = new.gasto_mes_id;

  if new.tipo = 'pago' then
    -- Release what was reserved, keeping the fortnight each reservation belonged to.
    for q in
      select quincena, sum(case when tipo = 'reserva' then valor else -valor end) as neto
      from movimientos where gasto_mes_id = new.gasto_mes_id and tipo in ('reserva', 'liberacion')
      group by quincena
    loop
      if q.neto > 0 then
        insert into movimientos (cartera_id, tipo, concepto, valor, fecha, quincena, gasto_mes_id, creado_por)
        values (new.cartera_id, 'liberacion', 'Reserva aplicada al pago', q.neto, new.fecha, q.quincena, new.gasto_mes_id, new.creado_por);
      end if;
    end loop;
    update gastos_mes set estado = 'pagado', fecha_pago = new.fecha where id = new.gasto_mes_id;
  elsif new.tipo = 'reserva' then
    update gastos_mes set estado = 'reservado'
    where id = new.gasto_mes_id and estado = 'pendiente' and v_reservado >= valor;
  elsif new.tipo = 'liberacion' then
    update gastos_mes set estado = 'pendiente'
    where id = new.gasto_mes_id and estado = 'reservado' and v_reservado < valor;
  end if;
  return new;
end $$;
create trigger trg_estado_gasto after insert on movimientos
for each row execute function actualizar_estado_gasto();

-- A one-off payment gets its monthly snapshot right away (the month of its due date).
create function crear_instancia_unica() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.tipo = 'unico' then
    select * into r from repartir(new.valor, new.pct_q1);
    insert into gastos_mes (gasto_id, cartera_id, mes, nombre, categoria, valor, valor_q1, valor_q2, fecha_limite, descripcion, extraordinario)
    values (new.id, new.cartera_id, date_trunc('month', new.fecha_limite)::date, new.nombre, new.categoria,
            new.valor, r.q1, r.q2, new.fecha_limite, new.descripcion, true);
  end if;
  return new;
end $$;
create trigger trg_instancia_unica after insert on gastos
for each row execute function crear_instancia_unica();

-- Creates the month's snapshots from the active recurring templates. Safe to call many times.
create function generar_gastos_mes(p_cartera uuid, p_mes date) returns int
language plpgsql set search_path = public as $$
declare g record; r record; n int := 0; v_mes date := date_trunc('month', p_mes)::date; v_dia int;
begin
  if not puede_cartera(p_cartera) then raise exception 'Sin acceso a la cartera'; end if;
  for g in select * from gastos where cartera_id = p_cartera and tipo = 'recurrente' and activo loop
    select * into r from repartir(g.valor, g.pct_q1);
    -- clamp the due day to the last day of the month (e.g. 31 in February)
    v_dia := least(g.dia_limite, extract(day from (v_mes + interval '1 month - 1 day'))::int);
    insert into gastos_mes (gasto_id, cartera_id, mes, nombre, categoria, valor, valor_q1, valor_q2, fecha_limite, descripcion)
    values (g.id, g.cartera_id, v_mes, g.nombre, g.categoria, g.valor, r.q1, r.q2, v_mes + (v_dia - 1), g.descripcion)
    on conflict (gasto_id, mes) where gasto_id is not null do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table hogares enable row level security;
alter table miembros enable row level security;
alter table carteras enable row level security;
alter table protegido_aportes enable row level security;
alter table gastos enable row level security;
alter table gastos_mes enable row level security;
alter table ingresos enable row level security;
alter table movimientos enable row level security;
alter table reportes enable row level security;

create policy hogares_ver on hogares for select using (id = mi_hogar());
create policy miembros_ver on miembros for select using (hogar_id = mi_hogar());
create policy miembros_clave on miembros for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy carteras_ver on carteras for select using (puede_cartera(id));

create policy protegido_ver on protegido_aportes for select using (puede_cartera(cartera_id));
create policy protegido_crear on protegido_aportes for insert with check (puede_cartera(cartera_id) and creado_por = auth.uid());
create policy protegido_editar on protegido_aportes for update using (puede_cartera(cartera_id))
  with check (puede_cartera(cartera_id));

create policy gastos_todo on gastos for all using (puede_cartera(cartera_id))
  with check (puede_cartera(cartera_id) and creado_por = auth.uid());

create policy gastos_mes_ver on gastos_mes for select using (puede_cartera(cartera_id));
create policy gastos_mes_crear on gastos_mes for insert with check (puede_cartera(cartera_id) and estado = 'pendiente');
create policy gastos_mes_editar on gastos_mes for update using (puede_cartera(cartera_id)) with check (puede_cartera(cartera_id));
create policy gastos_mes_borrar on gastos_mes for delete using (puede_cartera(cartera_id) and estado = 'pendiente');

create policy ingresos_ver on ingresos for select using (puede_cartera(cartera_id));
create policy ingresos_crear on ingresos for insert with check (puede_cartera(cartera_id) and creado_por = auth.uid());

-- The ledger is append-only: no update or delete policies exist.
create policy movimientos_ver on movimientos for select using (puede_cartera(cartera_id));
create policy movimientos_crear on movimientos for insert with check (puede_cartera(cartera_id) and creado_por = auth.uid());
create policy movimientos_gasto_dia_editar on movimientos for update
  using (tipo = 'gasto_extra' and puede_cartera(cartera_id))
  with check (tipo = 'gasto_extra' and puede_cartera(cartera_id) and creado_por = auth.uid());
create policy movimientos_gasto_dia_borrar on movimientos for delete
  using (tipo = 'gasto_extra' and puede_cartera(cartera_id));

create policy reportes_ver on reportes for select using (puede_cartera(cartera_id));
create policy reportes_crear on reportes for insert with check (puede_cartera(cartera_id));

-- Supabase projects may not include the default table grants. RLS remains the
-- access control; these grants only let authenticated clients reach the tables.
grant select on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
grant insert on movimientos, ingresos, protegido_aportes, gastos, gastos_mes, reportes to authenticated;
grant update on protegido_aportes to authenticated;
grant update, delete on movimientos to authenticated;
grant update, delete on gastos to authenticated;
grant delete on gastos_mes to authenticated;

-- Column-level limits: users cannot set an expense state by hand (triggers do it) or edit members.
revoke insert, update, delete on miembros from authenticated;
grant update (debe_cambiar_clave) on miembros to authenticated;
revoke update on gastos_mes from authenticated;
grant update (nombre, categoria, valor, valor_q1, valor_q2, fecha_limite, descripcion) on gastos_mes to authenticated;
revoke all on hogares, carteras from authenticated;
grant select on hogares, carteras to authenticated;
revoke update, delete on movimientos, ingresos, reportes from authenticated;
grant update, delete on movimientos to authenticated;
revoke all on all tables in schema public from anon;
grant select on v_saldos to authenticated;

drop policy gastos_todo on gastos;
create policy gastos_ver on gastos for select using (puede_cartera(cartera_id));
create policy gastos_crear on gastos for insert with check (puede_cartera(cartera_id) and creado_por = auth.uid());
create policy gastos_editar on gastos for update using (puede_cartera(cartera_id)) with check (puede_cartera(cartera_id));
create policy gastos_borrar on gastos for delete using (puede_cartera(cartera_id));
revoke update on gastos from authenticated;
grant update (nombre, categoria, valor, dia_limite, fecha_limite, pct_q1, descripcion, activo) on gastos to authenticated;

drop policy movimientos_gasto_dia_editar on movimientos;
create policy movimientos_gasto_dia_editar on movimientos for update
  using (tipo = 'gasto_extra' and puede_cartera(cartera_id))
  with check (tipo = 'gasto_extra' and puede_cartera(cartera_id));
revoke update on movimientos from authenticated;
grant update (concepto, categoria, valor, fecha, quincena, descripcion) on movimientos to authenticated;

create function validar_edicion_gasto_dia() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_libre bigint;
begin
  perform pg_advisory_xact_lock(hashtext(new.cartera_id::text));
  select saldo - reservado into v_libre from v_saldos where cartera_id = new.cartera_id;
  if new.valor - old.valor > v_libre then
    raise exception 'Dinero disponible insuficiente en la cartera';
  end if;
  return new;
end $$;
create trigger trg_validar_edicion before update of valor on movimientos
for each row execute function validar_edicion_gasto_dia();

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

create table tarjeta_cupos (
  cartera_id uuid primary key references carteras (id) on delete cascade,
  cupo bigint not null check (cupo > 0)
);
alter table tarjeta_cupos enable row level security;
create policy cupo_todo on tarjeta_cupos for all using (puede_cartera(cartera_id)) with check (puede_cartera(cartera_id));
grant select, insert, update on tarjeta_cupos to authenticated;

-- The server-side seed uses Supabase's service role and must be able to
-- create the initial household and users while still bypassing RLS.
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all functions in schema public to service_role;
