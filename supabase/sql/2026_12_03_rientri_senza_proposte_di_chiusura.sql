-- 03/12/2026, punto B1 del controllo di coerenza (approvato dall'utente).
-- Un cantiere proposto come finito esce dalle Scadenze, dal promemoria del lunedì e dalla lettera d'incarico
-- finché segreteria o Coordinatore non decidono (proposte-chiusura.js, 23/10/2026). fp_rientri_dovuti invece
-- lo contava ancora fra i rientri: conteggio della Zona Coordinatore (fp_riepilogo), colonna della segreteria
-- e avviso «rientri della tua zona» non coincidevano con le Scadenze. Casi al 03/12: 5 proposte di Caon del 27/11.
-- Qui si aggiunge solo la condizione, partendo dalla definizione nel database; se la riga non c'è una volta
-- sola ci si ferma. Respinta la proposta, il cantiere torna fra i rientri; accettata, il cantiere si chiude.
do $$
declare
  vecchio text := $x$    and r.g is not null
$x$;
  nuovo text := $x$    and r.g is not null
    and not exists (select 1 from public.cantieri_proposte_chiusura pc
                     where pc.cantiere_id = r.cantiere_id and pc.esito is null)
$x$;
  def text := pg_get_functiondef('public.fp_rientri_dovuti(text)'::regprocedure);
begin
  if (length(def) - length(replace(def, vecchio, ''))) / length(vecchio) <> 1 then
    raise exception 'fp_rientri_dovuti: la riga da correggere non c''è una volta sola';
  end if;
  execute replace(def, vecchio, nuovo);
end $$;
