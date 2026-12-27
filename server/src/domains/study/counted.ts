// What a comparison says it has: likes, and comments of those who were not shut out, that staff left in sight. Every change of either counts anew by this, in its own batch.
import { stays } from '../../see'
import { sql, Sql } from '../../sql'
/** `where`: about `analyses`. */
export const recountAnalyses = (where: Sql): Sql => sql`UPDATE analyses SET likes = (SELECT COUNT(*) FROM marks WHERE what = 'analysis-like' AND of_id = analyses.id), comments = (SELECT COUNT(*) FROM analysis_comments k WHERE k.analysis_id = analyses.id AND k.hidden_at IS NULL AND ${stays(new Sql('k.author_id', []))}) WHERE ${where}`
