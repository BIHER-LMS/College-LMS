import * as functions from 'firebase-functions';
import { createClient } from '@supabase/supabase-js';

// Setup Supabase Client
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

export const syncUserDeletion = functions.auth.user().onDelete(async (user) => {
  const uid = user.uid;
  if (!supabase) {
    console.warn(`Supabase credentials not configured; skipped syncUserDeletion for ${uid}.`);
    return;
  }
  console.log(`User ${uid} deleted in Firebase, deleting from Supabase...`);

  try {
    const { error } = await supabase
      .from('authed_users')
      .delete()
      .eq('uid', uid);

    if (error) {
      console.error('Error deleting user from Supabase:', error);
    } else {
      console.log(`Successfully deleted user ${uid} from Supabase.`);
    }
  } catch (err) {
    console.error('Unexpected error during deletion:', err);
  }
});
