import { create } from "zustand";
import type { Session } from "@supabase/supabase-js";
import type { Profile, VerifiedSession } from "@/services/schemas";
type State = {
  session: Session | null;
  profile: Profile | null;
  handshake: VerifiedSession | null;
  ready: boolean;
  setSession: (session: Session | null) => void;
  setProfile: (profile: Profile | null) => void;
  setHandshake: (handshake: VerifiedSession | null) => void;
  setReady: () => void;
};
export const useSession = create<State>((set) => ({
  session: null,
  profile: null,
  handshake: null,
  ready: false,
  setSession: (session) =>
    set((state) => ({
      session,
      ...(state.session?.user.id !== session?.user.id
        ? { profile: null, handshake: null }
        : {}),
    })),
  setProfile: (profile) => set({ profile }),
  setHandshake: (handshake) => set({ handshake }),
  setReady: () => set({ ready: true }),
}));
