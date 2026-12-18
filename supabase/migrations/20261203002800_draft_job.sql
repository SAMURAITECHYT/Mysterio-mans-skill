-- The fast way to edit a clip of someone talking: "draft" cuts a raw take and draws one plain picture per sentence in
-- seconds; "graphics" makes that cut for real and builds a storyboard with graphics on it.
alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs add constraint jobs_kind_check
  check (kind in ('stills', 'sketch', 'make', 'cut', 'footage', 'patch', 'undo', 'trim', 'voice', 'template', 'clip', 'style', 'preview', 'frames', 'pace', 'lean', 'carousel', 'transcribe', 'qa', 'combine', 'trial', 'example', 'draft', 'graphics'));
