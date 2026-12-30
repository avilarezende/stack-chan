# StackchanLatin-Regular.ttf

This is a build-time subset of Noto Sans Regular. It contains printable ASCII, the selection mark (●), and the glyphs used by the Brazilian Portuguese host catalog.

- Source: Noto Sans Regular
- License: SIL Open Font License 1.1; see `StackchanCJK-Regular.LICENSE.txt`

The host manifest publishes bitmap resources as `StackchanLatin-12` (UI chrome) and `StackchanLatin-18` (speech balloons) with `"localization": true`, so Moddable also pulls catalog glyphs that exist in this TTF. Sizes 24 and 32 abort on the generic CoreS3 right after WakeNet (`invalid size`).
