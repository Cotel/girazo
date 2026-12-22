import { Schema } from "effect";

export const LOUDEST = 100;

export const VolumeSchema = Schema.Int.check(
  Schema.isBetween({ maximum: LOUDEST, minimum: 0 })
);

export const ChannelSchema = Schema.Struct({
  isMuted: Schema.Boolean,
  volume: VolumeSchema,
});

export type Channel = typeof ChannelSchema.Type;

/** `System` does what the device asks for. */
export const MotionSchema = Schema.Literals(["System", "Full", "Reduced"]);

export type Motion = typeof MotionSchema.Type;

/** Music and effects are set separately. */
export const SettingsSchema = Schema.Struct({
  effects: ChannelSchema,
  motion: MotionSchema,
  music: ChannelSchema,
});

export type Settings = typeof SettingsSchema.Type;

export const NameSchema = Schema.Literals(["effects", "music"]);

export type Name = typeof NameSchema.Type;

export const ChangeSchema = Schema.TaggedUnion({
  SetsMotion: { motion: MotionSchema },
  SetsVolume: { name: NameSchema, volume: VolumeSchema },
  Silences: { isMuted: Schema.Boolean, name: NameSchema },
});

export type Change = typeof ChangeSchema.Type;

/** The volume at which the effects were measured. */
export const USUAL = 70;

export const initial: Settings = {
  effects: { isMuted: false, volume: USUAL },
  motion: "System",
  music: { isMuted: false, volume: USUAL },
};

/** Moving the volume also unmutes: otherwise it would seem broken. */
export const apply = (settings: Settings, change: Change): Settings =>
  ChangeSchema.match(change, {
    SetsMotion: ({ motion }) => ({ ...settings, motion }),
    SetsVolume: ({ name, volume }) => ({
      ...settings,
      [name]: { isMuted: false, volume },
    }),
    Silences: ({ isMuted, name }) => ({
      ...settings,
      [name]: { ...settings[name], isMuted },
    }),
  });

/** Squared, half the slider sounds roughly half as loud. */
export const gainOf = ({ isMuted, volume }: Channel) =>
  isMuted ? 0 : (volume / USUAL) ** 2;

export const isSilent = (channel: Channel) => gainOf(channel) === 0;
