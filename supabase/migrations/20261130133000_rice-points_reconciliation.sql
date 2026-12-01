alter table rice_intents add column provider_terminal_confirmed boolean not null default false;
alter table rice_intents add column refund_status text
  check (refund_status in ('duplicate_payment','payment_after_cancellation'));
alter table rice_intents add column refund_transaction_id text unique;
alter table rice_intents add column refund_received_at timestamptz;
alter table rice_intents add column refund_signal_recorded boolean not null default false;
alter table rice_intents add constraint rice_refund_has_verified_transaction check (
  (refund_status is null and refund_transaction_id is null and refund_received_at is null and not refund_signal_recorded)
  or (refund_status is not null and refund_transaction_id is not null and refund_received_at is not null
    and status in ('pending','expired','canceled'))
);
grant update (provider_terminal_confirmed, refund_status, refund_transaction_id, refund_received_at,
  refund_signal_recorded) on rice_intents to :"web_role";
