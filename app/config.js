// DukeBox settings — edit these, then reload the page.
window.DUKEBOX_CONFIG = {
  // Where the music lives. "audio/" = the audio folder next to index.html.
  // Could be a full web address ending in "/" if the files are hosted elsewhere.
  audioBase: "audio/",
  audioExt: ".m4a",

  // To stream the music from MEGA instead: upload the contents of the audio folder to a MEGA
  // folder, choose Share > Copy link (with the decryption key included), and paste the link here.
  // Example: "https://mega.nz/folder/AbCdEfGh#1234abcd..."   Leave "" to use audioBase.
  megaFolder: "https://mega.nz/folder/RUVmkDrK#GVZrTJRLT-wM6_djSbDa0A",

  // On the exhibit Mac (opened with Start DukeBox.command) play the copies in the audio folder instead of
  // downloading from MEGA, so the exhibit never touches MEGA's download limit. The web version uses MEGA.
  kioskUsesLocalAudio: true,


  lettersPerPage: 2,             // letter columns shown at once: 2 gives wide cards with the organist and occasion; 4 fits more, smaller
  maxQueue: 12,                  // most songs waiting in line at once
  maxPlaySeconds: 0,             // 0 = play every piece in full; e.g. 240 fades out long pieces at 4 minutes
  attractAfterSeconds: 45,       // light show + "touch to play" when nobody has touched it for this long
  clearSelectionAfterSeconds: 8, // forget a half-entered letter after this long
  musicVolume: 0.9,              // 0 to 1
  effectsVolume: 0.35,           // clicks, chimes and mechanism sounds; 0 turns them off
  adminHoldSeconds: 3,           // hold the DukeBox logo this long for the staff panel
  autoFullscreen: false,         // true: fill the whole screen on the first touch (web browsers). Off: use the staff panel's Full screen button
  hideCursor: false,             // true on the touchscreen to hide the mouse pointer
  // Recordings the website offers only to visitors in the United States (Airtable record ids).
  // The exhibit Mac always plays them. Vaughan Williams's Mass in G minor (1922) is public domain in
  // the US but still protected in the UK and EU until the end of 2028.
  usOnly: ["recs3cERyjT9Qoq7n"]
};
