import { z } from "zod";

export const patchOpSchema = z.looseObject({
  op: z.enum(["replace", "retype", "split", "rename", "setDerived"]),
  target: z.string().max(200).optional(),
  name: z.string().max(200).optional(),
  unit: z.string().max(200).optional(),
  node: z.record(z.string(), z.unknown()).optional(),
  fields: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
  derived: z.record(z.string(), z.unknown()).optional(),
});

export const patchSchema = z.object({
  ops: z.array(patchOpSchema).min(1).max(50),
  reason: z.string().min(1).max(1000),
  findings: z.array(z.string().max(500)).max(20).default([]),
});

export const modelOutputSchema = z.object({
  patches: z.array(patchSchema).min(1).max(3),
});

export type PatchOp = z.infer<typeof patchOpSchema>;
export type Patch = z.infer<typeof patchSchema>;

export const proposeRequestSchema = z.object({
  runId: z.string().min(1).max(100),
  round: z.number().int().min(1).max(12),
  mode: z.enum(["structure", "naming"]),
  description: z.record(z.string(), z.unknown()),
  findings: z.array(z.record(z.string(), z.unknown())).max(40),
  excerpts: z
    .array(
      z.object({
        sample: z.number().int().min(0),
        offset: z.number().int().min(0),
        hex: z
          .string()
          .max(8192)
          .regex(/^[0-9a-fA-F]*$/, "hex must contain only hexadecimal digits"),
      }),
    )
    .max(16)
    .refine(
      (excerpts) => excerpts.reduce((sum, excerpt) => sum + excerpt.hex.length / 2, 0) <= 4096,
      { message: "excerpts exceed 4 KB in total" },
    ),
  anchors: z
    .array(
      z.object({
        sample: z.number().int().min(0),
        value: z.string().max(200),
        label: z.string().max(200).optional(),
        hits: z.array(z.number().int().min(0)).max(100),
      }),
    )
    .max(20),
  failures: z.array(z.record(z.string(), z.unknown())).max(5),
  note: z.string().max(500).optional(),
});

export type ProposeRequest = z.infer<typeof proposeRequestSchema>;

export const proposeResponseSchema = z.object({
  patches: z.array(patchSchema).min(1).max(3),
  model: z.string(),
  usage: z.object({ input: z.number(), output: z.number() }),
  ms: z.number(),
});

export type ProposeResponse = z.infer<typeof proposeResponseSchema>;
