-- Fournisseur de transcription Groq (Whisper), très économique. Secret : GROQ_API_KEY.
insert into ia_providers (id, nom, actif, priorite, capacites, modele_audio, note) values
  ('groq', 'Groq Whisper', true, 5, '{audio}', 'whisper-large-v3-turbo', 'Transcription vocale — secret GROQ_API_KEY (ignoré tant que la clé est absente)')
on conflict (id) do update set capacites = excluded.capacites, modele_audio = excluded.modele_audio;
