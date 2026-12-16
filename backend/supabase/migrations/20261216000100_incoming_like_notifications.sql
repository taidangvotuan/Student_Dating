-- A first, unanswered like notifies the liked student so they can like back or skip.
-- The new value is only used by later transactions, so it can be added inside the migration transaction.
alter type public.notification_type add value if not exists 'DUOC_THICH';
