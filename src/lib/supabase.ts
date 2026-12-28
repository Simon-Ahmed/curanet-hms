import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://flkjuhdbkcctmsajzxta.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZsa2p1aGRia2NjdG1zYWp6eHRhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc3NDM5MTksImV4cCI6MjEwMzMxOTkxOX0.gFXDco8g1rdLanHXJuqXasfNepMYy7y6tqM5uHzCdnw';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
