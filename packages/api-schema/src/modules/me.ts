import { Type, type Static } from 'typebox';
import { Timestamp, Uuid } from '../common';
import { defineRoute } from '../route';

export const User = Type.Object({
  id: Uuid,
  email: Type.Union([Type.String(), Type.Null()]),
  displayName: Type.Union([Type.String(), Type.Null()]),
  createdAt: Timestamp,
  /** How the caller proved who they are; only GET /v1/me fills it. Remote /access refuses anything but `session`. */
  via: Type.Optional(Type.Union([Type.Literal('session'), Type.Literal('oauth'), Type.Literal('api_key')])),
});
export type User = Static<typeof User>;

export const me = {
  get: defineRoute({
    method: 'GET',
    path: '/v1/me',
    auth: 'user',
    summary: 'The signed-in user',
    tags: ['me'],
    response: User,
  }),
  update: defineRoute({
    method: 'PATCH',
    path: '/v1/me',
    auth: 'user',
    summary: 'Update the signed-in user',
    tags: ['me'],
    body: Type.Object(
      { displayName: Type.Union([Type.String({ minLength: 1, maxLength: 80 }), Type.Null()]) },
      { additionalProperties: false },
    ),
    response: User,
  }),
};
