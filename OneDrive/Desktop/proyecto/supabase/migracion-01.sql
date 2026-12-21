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
