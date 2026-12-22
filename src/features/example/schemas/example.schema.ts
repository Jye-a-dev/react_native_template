import { z } from 'zod';

export const exampleStatusSchema = z.enum(['active', 'archived']);

export const exampleItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  status: exampleStatusSchema,
});

export const exampleListSchema = z.array(exampleItemSchema);
