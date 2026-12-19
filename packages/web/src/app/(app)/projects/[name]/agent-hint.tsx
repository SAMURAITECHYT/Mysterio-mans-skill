import { sendingTo } from './agent-request';

/** Says what the ⧉ buttons do: on npm start with an agent set they send the request, and it starts at once; otherwise they copy it. */
export function AgentHint() {
  const agent = sendingTo();
  return agent ? <>Buttons marked ⧉ send a request to {agent}: it starts at once.</> : <>Buttons marked ⧉ copy a request: paste it into your agent’s chat.</>;
}
