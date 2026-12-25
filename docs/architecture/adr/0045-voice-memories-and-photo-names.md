# ADR-0045: Voice memories, album-page scanning and names on photos

- Status: Accepted · Date: 2026-12-24
- Relates to: ADR-0004 (vault, validation, immutability), ADR-0015 (photo albums, people in a photo as
  `document_link` rows), ADR-0027 (visibility and sharing), ADR-0009 (machine output is only a
  proposal), ADR-0034 (permanent deletion)

## Context

Two things families lose first are an elder's voice and the knowledge of who is in an old photo. The
vault already stores sound and pictures safely, but there was no way to record in the app, no place
for the words of a recording, and "people in this photo" could not say who is where. Photographing a
loose album one print at a time is slow.

## Decision

1. **A voice memory is an ordinary vault document** (category `audio`) linked to the person. There is
   no new record type, so validation, malware scan, encryption, immutability, audience, selected
   members, takedown, recycle bin, purge, archive export and audit apply unchanged. Recording needs
   `document.upload`. The microphone is opened only by pressing Record and is released on Stop;
   nothing is sent until Save. One line reminds people to ask before recording someone. Where
   recording is impossible or refused, an existing sound file can be added.
2. **Containers are named for what they hold.** Browsers record sound in WebM (Chrome, Android) or
   MP4 (Safari), which the validator called video. If every declared track is sound, the type is now
   `audio/webm` or `audio/mp4`; anything unclear stays video. Nothing that was refused is now accepted.
3. **A transcript is typed by a person**, in the nullable column `document.transcript`, and is part
   of the versioned metadata: every change keeps the earlier text (`document_metadata_version`), and
   the existing edit rule applies (the uploader or a document manager; on a private record only its
   owner). It is *content*: withheld, in every version, from someone who may not open the contents.
   Only audio and video may have one. There is no speech-to-text, here or at a third party. The
   archive includes it only next to a recording the exporter may download.
4. **Playback uses the signed `stream` delivery** and now answers a single byte range (`206`), which
   Safari's player requires. Authorisation is evaluated again for every part.
5. **An album page is cut in the browser.** The page photo stays on the device; each print is drawn
   to a canvas and uploaded as its own JPEG `photo` (the camera's own metadata, location included, is
   not carried over). The upload endpoint accepts `person_ids`, linked in the same transaction, so a
   print is never stored less protected than the people in it need, even for a moment. Every pointer
   action has a keyboard and number-field equivalent. Perspective is not corrected.
6. **A name on a photo is placed by hand.** Four nullable columns on the person's `document_link`
   (`tag_x`, `tag_y`, `tag_w`, `tag_h`) hold a point or a box as fractions of the upright image, with
   a database check that a mark is complete, inside the picture and on a person link.
   **The product does not detect, recognise, compare or suggest faces**, and marks are never used to
   train or match anything; changing that needs a new ADR.
7. **Who may mark, and who sees it.** Marking needs the right to manage that photo (as for its
   metadata), access to its contents and sight of that person; otherwise 403 or 404. `GET
   /documents/{id}/people` leaves out people the viewer may not see, without a count or placeholder,
   and a hidden person's link answers exactly like one that does not exist.
8. **Marks follow the link.** Unlinking or permanently deleting a person deletes the mark. Merging two
   people keeps it: if both were linked to a photo, the surviving link takes over the merged person's
   mark, and undoing the merge gives it back.

## Consequences

- The `Permissions-Policy` header allows the microphone for this site only (`microphone=(self)`;
  camera stays off, as the phone's camera app takes the picture) and the content policy allows
  `media-src 'self' blob:` for listening back.
- Migration `d2e7f4a9c613` only adds nullable columns; both tables already have row-level security.
  Its downgrade refuses while any transcript (including earlier versions) or mark exists.
- Permanently deleting a person removes the link but not the recording or its transcript, as for every
  document today. Whoever owns the recording deletes it separately.
- A hidden person's *face* is still visible in a photo shared with others. The audience ceiling for
  protected people (ADR-0027 §5) is what limits that, not the missing name.

## Alternatives considered

- **A `voice_memory` table**: would need its own sharing, takedown, export and purge rules.
- **Transcript in a separate table**: a second history and permission path for one text field.
- **Transcript in `description`**: mixes a caption, visible to all who may view the record, with content.
- **A `photo_tag` table**: allows a mark without a link and so two answers to "who is in this photo".
- **Uploading the whole page and cutting on the server**: stores a picture nobody asked to keep.
- **Automatic transcription or face detection**: outside processing or biometric data of relatives who
  never agreed to it.
