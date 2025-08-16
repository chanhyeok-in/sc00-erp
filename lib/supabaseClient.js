import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://aqbtusxjqxkcnzfhlbxr.supabase.co'
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFxYnR1c3hqcXhrY256ZmhsYnhyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTMyMzI0MjYsImV4cCI6MjA2ODgwODQyNn0.NTaevWKB-iRrQiiMwD6xnjZIdzdZO8EoCmvfh5VzDZQ'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
