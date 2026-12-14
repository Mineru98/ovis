### Fixed
- Saved prompts are kept apart from the shared preferences, one prompt at a time, so prompts of
  tens of KB each save and reach every device instead of being refused once the 64 KB settings were
  full. A prompt the server refuses or cannot take yet says so in the Saved prompts dialog with
  Retry, survives a reload, and is sent once the server takes it; an edit another device made to the
  same prompt first lets you keep yours or take theirs. A theme change no longer resends every
  prompt to every device, and an existing list moves over on its own when the server starts. An
  older Ovis you go back to still shows the list, and what you change there comes along when you
  update again; a page left open from before the update asks to be reloaded instead of dropping a
  prompt edit, and one it had not sent yet is sent after the reload.
