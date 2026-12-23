import { Problem } from '@mc/shared';
import { z } from 'zod';

/** `:id` path parameter of every resource route. */
export const IdParams = z.object({ id: z.uuid() });

/** OpenAPI security requirement for routes that need a login token. */
export const bearerAuth = [{ bearerAuth: [] }];

/** Every error response is a problem-details body; documented once for all routes. */
export const problemResponses = { '4xx': Problem, '5xx': Problem };
