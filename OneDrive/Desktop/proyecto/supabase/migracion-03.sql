create table tarjeta_cupos (
  cartera_id uuid primary key references carteras (id) on delete cascade,
  cupo bigint not null check (cupo > 0)
);
alter table tarjeta_cupos enable row level security;
create policy cupo_todo on tarjeta_cupos for all using (puede_cartera(cartera_id)) with check (puede_cartera(cartera_id));
grant select, insert, update on tarjeta_cupos to authenticated;
