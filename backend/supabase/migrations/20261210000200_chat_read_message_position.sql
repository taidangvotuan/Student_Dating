alter table public.conversation_reads
  add column last_read_message_id uuid references public.messages(id) on delete set null on update cascade;

-- Translate legacy wall-clock receipts to the newest incoming message they covered.
with previous_positions as (
  select receipt.conversation_id, receipt.student_id, last_message.id, last_message.sent_at
  from public.conversation_reads as receipt
  cross join lateral (
    select message.id, message.sent_at
    from public.messages as message
    where message.conversation_id = receipt.conversation_id
      and message.sender_id <> receipt.student_id
      and message.sent_at <= receipt.last_read_at
    order by message.sent_at desc, message.id desc
    limit 1
  ) as last_message
)
update public.conversation_reads as receipt
set last_read_at = previous_positions.sent_at, last_read_message_id = previous_positions.id
from previous_positions
where receipt.conversation_id = previous_positions.conversation_id
  and receipt.student_id = previous_positions.student_id;

delete from public.conversation_reads where last_read_message_id is null;

create index conversation_reads_last_read_message_id_idx
  on public.conversation_reads(last_read_message_id);
