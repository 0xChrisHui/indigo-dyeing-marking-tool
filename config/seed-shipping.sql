-- Run within the fresh template database's seed transaction.
select set_config('indigo.template_shipping_rates', :'template_shipping_rates', true);

do $$
declare
  rate record;
begin
  if current_user <> 'test_migrator' or current_schema() is distinct from 'business_test' or inet_server_addr() is not null then
    raise exception 'Shipping seed requires the isolated local rehearsal schema and migrator';
  end if;

  for rate in
    select key as country, value::integer as cents
    from jsonb_each_text(current_setting('indigo.template_shipping_rates')::jsonb)
  loop
    insert into shipping_rates (country_code, region_key, cents_per_kg, currency)
    select country_code, region_key, rate.cents, 'USD'
    from country_region_map
    where country_code = rate.country and region_key <> 'cn'
    on conflict (country_code) do update
      set cents_per_kg = excluded.cents_per_kg
      where shipping_rates.currency = 'USD';

    if not found then
      raise exception 'No international shipping destination for %', rate.country;
    end if;
  end loop;
end
$$;
