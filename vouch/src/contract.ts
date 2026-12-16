// The three calls the form makes, as the server takes and answers them. The server's own definition is kin-baas's
// contract/, whose CI checks test/api.json and refusals.json here against it (README, "What kin-baas checks").
export type Calls = {
  // Null for a used, expired or wrong link. Nothing about the member: a link can be forwarded.
  get_vouch_landing: {
    args: { p_token: string };
    response: { maxChoices: number; options: { id: string; label: string; phrase: string }[] } | null;
  };
  // p_options: one to five option ids, in the friend's order. p_submission: the random key the form makes, which is also
  // the withdrawal key; a retry with it returns the vouch it already made.
  submit_vouch: {
    args: {
      p_token: string;
      p_submission: string;
      p_options: string[];
      p_author_name: string;
      p_city: string;
      p_state: string;
      p_consent: boolean;
    };
    response: { vouch: string; status: 'submitted' };
  };
  withdraw_vouch: {
    args: { p_withdraw_token: string };
    response: { status: 'withdrawn' };
  };
};

export type FormCall = keyof Calls;
export type Args<F extends FormCall> = Calls[F]['args'];
export type Response<F extends FormCall> = Calls[F]['response'];
