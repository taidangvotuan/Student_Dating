-- Enforce the shorter limit on new writes without rewriting message history.
alter table public.messages
  add constraint messages_body_max_1000 check (char_length(body) <= 1000) not valid;
