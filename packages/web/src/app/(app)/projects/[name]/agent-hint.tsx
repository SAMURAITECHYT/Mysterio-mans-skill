import { canLinkAgent, sendingTo } from './agent-request';

/** Says what the ⧉ buttons do: on npm start with an agent set they send the request, and it starts at once; otherwise they copy it. */
export function AgentHint() {
  const agent = sendingTo();
  return agent ? <>Buttons marked ⧉ send a request to {agent}: it starts at once.</> : <>Buttons marked ⧉ copy a request: paste it into your agent’s chat.</>;
}

/**
 * On the user's own computer with no agent linked, where a note's request is only copied: how to have notes start by
 * themselves instead. The words name the guide's section ("Sending notes straight to your agent"), so an agent asked
 * to do it finds the steps. Nothing where it cannot be done (a hosted service, or one reached from other computers).
 */
export function LinkAgentHint() {
  if (!canLinkAgent()) return null;
  return <>Want notes to start by themselves? Ask your agent to turn on “Sending notes straight to your agent” from the ContentSkills guide.</>;
}
