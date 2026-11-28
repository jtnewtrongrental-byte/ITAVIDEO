<?php
declare(strict_types=1);

namespace ItaMeet\Services;

use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Database;

final class IntelligenceService
{
    private const POSITIVE = [
        'great', 'good', 'excellent', 'love', 'like', 'happy', 'helpful', 'clear', 'agree', 'agreed',
        'nice', 'perfect', 'thanks', 'thank', 'awesome', 'win', 'success', 'progress', 'ready', 'excited',
    ];

    private const NEGATIVE = [
        'bad', 'problem', 'issue', 'blocked', 'blocker', 'confusing', 'unclear', 'late', 'delay',
        'difficult', 'hard', 'missing', 'broken', 'concern', 'worried', 'risk', 'fail', 'hate',
    ];

    private const STOPWORDS = [
        'the', 'and', 'for', 'that', 'this', 'with', 'have', 'from', 'they', 'will', 'would', 'there',
        'their', 'what', 'when', 'where', 'which', 'about', 'into', 'than', 'then', 'them', 'these',
        'those', 'been', 'being', 'were', 'was', 'are', 'our', 'you', 'your', 'his', 'her', 'its',
        'not', 'but', 'can', 'could', 'should', 'would', 'just', 'now', 'how', 'why', 'all', 'any',
        'each', 'more', 'most', 'some', 'such', 'only', 'own', 'same', 'too', 'very', 'also', 'much',
        'many', 'like', 'make', 'made', 'need', 'needs', 'going', 'want', 'wants', 'okay', 'yeah',
        'right', 'well', 'here', 'who', 'whom', 'because', 'before', 'after', 'over', 'under', 'again',
        'still', 'even', 'back', 'through', 'think', 'know', 'see', 'look', 'really', 'thing', 'things',
        'everyone', 'today', 'first', 'next', 'week', 'short', 'welcome', 'sounds', 'good', 'great',
        'perfect', 'thanks', 'thank', 'okay', 'ok', 'sure', 'yes', 'maybe', 'lot', 'little',
    ];

    public static function analyze(array $meeting, bool $requireAccess = true): array
    {
        $meetingId = (int) $meeting['id'];
        if ($requireAccess && !self::canView($meeting)) {
            throw new ApiException('forbidden', 'Only the host or a co-host can view meeting intelligence.', 403);
        }

        $pdo = Database::pdo();
        $captionStmt = $pdo->prepare(
            'SELECT c.id, c.participant_id, c.speaker_name, c.text, c.start_ms, c.end_ms, c.created_at
             FROM captions c WHERE c.meeting_id = ? ORDER BY c.id ASC LIMIT 2000'
        );
        $captionStmt->execute([$meetingId]);
        $captions = $captionStmt->fetchAll();

        $attendanceStmt = $pdo->prepare(
            'SELECT p.id, p.display_name, p.role, p.status,
                    COALESCE(SUM(GREATEST(0, TIMESTAMPDIFF(SECOND, a.joined_at, COALESCE(a.left_at, UTC_TIMESTAMP())))), 0) AS seconds
             FROM meeting_participants p LEFT JOIN attendance a ON a.participant_id = p.id
             WHERE p.meeting_id = ? GROUP BY p.id, p.display_name, p.role, p.status
             ORDER BY seconds DESC'
        );
        $attendanceStmt->execute([$meetingId]);
        $attendance = $attendanceStmt->fetchAll();

        $chatCount = (int) $pdo->query('SELECT COUNT(*) FROM chat_messages WHERE meeting_id = ' . $meetingId . ' AND deleted_at IS NULL')->fetchColumn();
        $pollCount = (int) $pdo->query('SELECT COUNT(*) FROM polls WHERE meeting_id = ' . $meetingId)->fetchColumn();
        $questionCount = (int) $pdo->query('SELECT COUNT(*) FROM questions WHERE meeting_id = ' . $meetingId)->fetchColumn();

        $segments = [];
        foreach ($captions as $row) {
            $text = trim(preg_replace('/\s+/', ' ', (string) $row['text']) ?? '');
            if ($text === '') {
                continue;
            }
            $segments[] = [
                'id' => (int) $row['id'],
                'speaker' => (string) $row['speaker_name'],
                'participant_id' => $row['participant_id'] ? (int) $row['participant_id'] : null,
                'text' => $text,
                'start_ms' => (int) $row['start_ms'],
                'end_ms' => (int) $row['end_ms'],
            ];
        }

        $words = [];
        $speakerTalk = [];
        $speakerWords = [];
        $positive = 0;
        $negative = 0;
        $seenTexts = [];
        foreach ($segments as $segment) {
            $tokens = self::tokens($segment['text']);
            foreach ($tokens as $token) {
                $words[] = $token;
                if (in_array($token, self::POSITIVE, true)) {
                    $positive++;
                }
                if (in_array($token, self::NEGATIVE, true)) {
                    $negative++;
                }
            }
            $speakerTalk[$segment['speaker']] = ($speakerTalk[$segment['speaker']] ?? 0)
                + max(0, $segment['end_ms'] - $segment['start_ms']) / 1000;
            $speakerWords[$segment['speaker']] = ($speakerWords[$segment['speaker']] ?? 0) + count($tokens);
            $seenTexts[$segment['text']] = ($seenTexts[$segment['text']] ?? 0) + 1;
        }

        $frequencies = array_count_values($words);
        arsort($frequencies);
        $topics = [];
        foreach ($frequencies as $term => $count) {
            if ($count < 2 || in_array($term, self::STOPWORDS, true)) {
                continue;
            }
            $topics[] = ['term' => $term, 'count' => $count];
            if (count($topics) >= 8) {
                break;
            }
        }
        $topicWeight = [];
        foreach ($frequencies as $term => $count) {
            if (!in_array($term, self::STOPWORDS, true)) {
                $topicWeight[$term] = $count;
            }
        }

        $scored = [];
        foreach ($segments as $index => $segment) {
            $tokens = self::tokens($segment['text']);
            $score = 0;
            foreach ($tokens as $token) {
                $score += $topicWeight[$token] ?? 0;
            }
            $score += min(4, count($tokens) / 8);
            if ($index < 5) {
                $score += 2;
            }
            $scored[] = ['index' => $index, 'score' => $score, 'segment' => $segment];
        }
        usort($scored, static fn (array $a, array $b): int => $b['score'] <=> $a['score']);
        $summarySegments = array_slice($scored, 0, 4);
        usort($summarySegments, static fn (array $a, array $b): int => $a['index'] <=> $b['index']);
        $summaryParts = [];
        foreach ($summarySegments as $item) {
            if (mb_strlen($item['segment']['text']) >= 20) {
                $summaryParts[] = $item['segment']['text'];
            }
        }
        $summary = $summaryParts
            ? implode(' ', array_slice($summaryParts, 0, 3))
            : 'This meeting did not produce enough captions for a reliable summary. Turn on live captions next time to build an intelligence report automatically.';

        $actionItems = [];
        $decisions = [];
        $questions = [];
        $actionPattern = '/\b(will|need to|needs to|have to|has to|should|must|action item|follow[ -]?up|send|share|prepare|schedule|review|update|create|fix|test|deploy|assign|owner)\b/i';
        $decisionPattern = '/\b(decided|decision|agreed|agree|approved|we will use|we\'ll use|go with|going with|finalized|chosen|let\'s do)\b/i';
        foreach ($segments as $segment) {
            $sentences = preg_split('/(?<=[.!?])\s+/u', $segment['text']) ?: [$segment['text']];
            foreach ($sentences as $sentenceIndex => $sentence) {
                $sentence = trim((string) $sentence);
                if (mb_strlen($sentence) < 8) {
                    continue;
                }
                $at = $segment['start_ms'] + ($sentenceIndex * 900);
                if (str_ends_with($sentence, '?')) {
                    $questions[] = ['text' => $sentence, 'speaker' => $segment['speaker'], 'at_ms' => $at];
                    continue;
                }
                if (preg_match($decisionPattern, $sentence) && mb_strlen($sentence) >= 14) {
                    $decisions[] = ['text' => $sentence, 'speaker' => $segment['speaker'], 'at_ms' => $at];
                } elseif (preg_match($actionPattern, $sentence) && mb_strlen($sentence) >= 14) {
                    $actionItems[] = ['text' => $sentence, 'speaker' => $segment['speaker'], 'at_ms' => $at];
                }
            }
        }
        $decisions = self::uniqueItems($decisions, 8);
        $actionItems = self::uniqueItems($actionItems, 12);
        $questions = self::uniqueItems($questions, 10);

        $totalTalk = array_sum($speakerTalk);
        if ($totalTalk <= 0) {
            $totalTalk = array_sum($speakerWords);
            foreach ($speakerWords as $speaker => $count) {
                $speakerTalk[$speaker] = $count;
            }
        }
        arsort($speakerTalk);
        $talkTime = [];
        foreach ($speakerTalk as $speaker => $seconds) {
            $talkTime[] = [
                'name' => $speaker,
                'seconds' => (int) round($seconds),
                'percent' => $totalTalk > 0 ? (int) round(($seconds / $totalTalk) * 100) : 0,
            ];
        }

        $duration = self::durationSeconds($meeting, $attendance);
        $wordCount = count($words);
        $speakerCount = count($talkTime);
        $engagement = self::engagementScore($talkTime, $wordCount, $duration, $chatCount, $pollCount, $questionCount, $speakerCount);
        $sentimentRaw = $positive + $negative > 0 ? ($positive - $negative) / ($positive + $negative) : 0;
        $confidence = $wordCount >= 120 ? 'high' : ($wordCount >= 30 ? 'medium' : 'low');

        $signals = [];
        if ($confidence === 'low') {
            $signals[] = ['tone' => 'info', 'title' => 'Low transcript confidence', 'detail' => 'Captions were short or disabled. Enable CC in the room to improve this report.'];
        }
        $dominant = $talkTime[0] ?? null;
        if ($dominant && $dominant['percent'] >= 68 && $speakerCount > 1) {
            $signals[] = ['tone' => 'warn', 'title' => 'One voice dominated', 'detail' => $dominant['name'] . ' held ' . $dominant['percent'] . '% of captured talk time. Consider inviting others in.'];
        }
        if ($actionItems === []) {
            $signals[] = ['tone' => 'warn', 'title' => 'No action items captured', 'detail' => 'Close the loop by assigning owners and dates before people leave.'];
        }
        if ($decisions === []) {
            $signals[] = ['tone' => 'info', 'title' => 'No explicit decisions', 'detail' => 'The transcript did not contain a clear decision. Capture one in the summary.'];
        }
        if ($engagement >= 70) {
            $signals[] = ['tone' => 'good', 'title' => 'Healthy interaction', 'detail' => 'Conversation was distributed and collaboration signals were strong.'];
        }

        $timeline = [];
        foreach (array_slice($segments, 0, 24) as $segment) {
            $timeline[] = [
                'at_sec' => (int) floor($segment['start_ms'] / 1000),
                'speaker' => $segment['speaker'],
                'text' => $segment['text'],
            ];
        }

        return [
            'meeting' => (new MeetingService())->publicMeeting($meeting),
            'generated_at' => gmdate('c'),
            'transcript_available' => $segments !== [],
            'confidence' => $confidence,
            'stats' => [
                'captions' => count($segments),
                'words' => $wordCount,
                'speakers' => $speakerCount,
                'duration_sec' => $duration,
                'chat_messages' => $chatCount,
                'polls' => $pollCount,
                'questions' => $questionCount,
                'sentiment' => round($sentimentRaw, 2),
                'engagement' => $engagement,
            ],
            'summary' => $summary,
            'talk_time' => $talkTime,
            'topics' => $topics,
            'action_items' => $actionItems,
            'decisions' => $decisions,
            'questions' => $questions,
            'signals' => $signals,
            'timeline' => $timeline,
            'attendance' => array_map(static fn (array $row): array => [
                'name' => $row['display_name'],
                'role' => $row['role'],
                'status' => $row['status'],
                'seconds' => (int) $row['seconds'],
            ], $attendance),
        ];
    }

    public static function reportMarkdown(array $report): string
    {
        $meeting = $report['meeting'];
        $lines = [
            '# Meeting intelligence — ' . $meeting['title'],
            '',
            'Date: ' . ($meeting['start_at'] ?: $meeting['created_at'] ?? '') . ' (UTC)',
            'Host: ' . $meeting['host_name'],
            'Engagement: ' . $report['stats']['engagement'] . '/100 (confidence: ' . $report['confidence'] . ')',
            '',
            '## Summary',
            $report['summary'],
            '',
            '## Talk time',
        ];
        foreach ($report['talk_time'] as $speaker) {
            $lines[] = '- ' . $speaker['name'] . ': ' . $speaker['percent'] . '% (' . $speaker['seconds'] . 's)';
        }
        $lines[] = '';
        $lines[] = '## Decisions';
        if ($report['decisions']) {
            foreach ($report['decisions'] as $item) {
                $lines[] = '- ' . $item['speaker'] . ': ' . $item['text'];
            }
        } else {
            $lines[] = '- None captured.';
        }
        $lines[] = '';
        $lines[] = '## Action items';
        if ($report['action_items']) {
            foreach ($report['action_items'] as $item) {
                $lines[] = '- [ ] ' . $item['text'] . ' (' . $item['speaker'] . ')';
            }
        } else {
            $lines[] = '- None captured.';
        }
        $lines[] = '';
        $lines[] = '## Open questions';
        if ($report['questions']) {
            foreach ($report['questions'] as $item) {
                $lines[] = '- ' . $item['text'] . ' (' . $item['speaker'] . ')';
            }
        } else {
            $lines[] = '- None captured.';
        }
        $lines[] = '';
        $lines[] = '## Topics';
        $lines[] = implode(', ', array_map(static fn (array $topic): string => $topic['term'], $report['topics'])) ?: 'Not enough transcript data.';
        $lines[] = '';
        $lines[] = 'Generated locally by ITA Meet. No audio was sent to an AI service.';
        return implode("\n", $lines) . "\n";
    }

    private static function canView(array $meeting): bool
    {
        if (Auth::isAdmin()) {
            return true;
        }
        if (Auth::isHost($meeting) || Auth::isCohost((int) $meeting['id'])) {
            return true;
        }
        return false;
    }

    private static function tokens(string $text): array
    {
        preg_match_all('/[a-z][a-z\'’-]{3,}/iu', mb_strtolower($text), $matches);
        $tokens = [];
        foreach ($matches[0] ?? [] as $token) {
            $token = str_replace('’', "'", (string) $token);
            if (!in_array($token, self::STOPWORDS, true)) {
                $tokens[] = $token;
            }
        }
        return $tokens;
    }

    private static function uniqueItems(array $items, int $limit): array
    {
        $seen = [];
        $result = [];
        foreach ($items as $item) {
            $key = mb_strtolower(preg_replace('/\s+/', ' ', $item['text']) ?? '');
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $result[] = $item;
            if (count($result) >= $limit) {
                break;
            }
        }
        return $result;
    }

    private static function durationSeconds(array $meeting, array $attendance): int
    {
        if (!empty($meeting['started_at'])) {
            $start = strtotime((string) $meeting['started_at'] . ' UTC');
            $end = !empty($meeting['ended_at']) ? strtotime((string) $meeting['ended_at'] . ' UTC') : time();
            if ($start !== false && $end !== false) {
                return max(0, $end - $start);
            }
        }
        return max(0, ...array_map(static fn (array $row): int => (int) $row['seconds'], $attendance ?: [['seconds' => 0]]));
    }

    private static function engagementScore(array $talkTime, int $words, int $duration, int $chat, int $polls, int $questions, int $speakers): int
    {
        $balance = 0.0;
        if ($speakers > 1) {
            $entropy = 0.0;
            foreach ($talkTime as $speaker) {
                $p = max(0.0001, ((int) $speaker['percent']) / 100);
                $entropy -= $p * log($p, 2);
            }
            $balance = min(1, $entropy / log($speakers, 2));
        } elseif ($speakers === 1) {
            $balance = 0.2;
        }
        $coverage = min(1, $words / max(60, $duration * 1.4));
        $interaction = min(1, ($chat + $polls * 2 + $questions * 1.5) / max(1, $speakers * 2));
        $durationFactor = $duration > 0 ? min(1, $duration / 900) : 0;
        $score = ($balance * 40) + ($coverage * 30) + ($interaction * 20) + ($durationFactor * 10);
        return max(5, min(100, (int) round($score)));
    }
}
