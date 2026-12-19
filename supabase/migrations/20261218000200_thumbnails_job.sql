-- After a video is made: "thumbnails" measures its frames and lays the best of them out on a numbered sheet, for the
-- person or their agent to pick a thumbnail from. It only reads the finished video.
alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs add constraint jobs_kind_check
  check (kind in ('stills', 'sketch', 'make', 'cut', 'footage', 'patch', 'undo', 'trim', 'voice', 'template', 'clip', 'style', 'preview', 'frames', 'pace', 'lean', 'carousel', 'transcribe', 'qa', 'combine', 'trial', 'example', 'draft', 'graphics', 'thumbnails'));
