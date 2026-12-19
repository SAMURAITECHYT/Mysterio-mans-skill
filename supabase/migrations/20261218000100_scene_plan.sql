-- A talking-head video is filled in one scene at a time while the user watches. The plan says what goes on each scene, how
-- far it is and what was sent for it (packages/shared/src/scene-plan.ts). Null for a video that is not made this way.
alter table public.projects add column scene_plan jsonb;
