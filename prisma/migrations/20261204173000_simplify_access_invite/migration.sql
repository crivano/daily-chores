-- Link de indicação único por profissional: os escopos oferecidos passam a vir de User.professionalScopes.
ALTER TABLE "AccessInvite" DROP COLUMN IF EXISTS "scopes";
