<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Services\IntelligenceService;
use ItaMeet\Services\MeetingService;
use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Database;
use ItaMeet\Support\Response;

final class IntelligenceController
{
    public static function index(array $params): never
    {
        $user = Auth::requireUser();
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        Response::json(IntelligenceService::analyze($meeting));
    }

    public static function markdown(array $params): never
    {
        Auth::requireUser();
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        $report = IntelligenceService::analyze($meeting);
        $filename = 'itameet-intelligence-' . $meeting['code'] . '.md';
        header('Content-Type: text/markdown; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $filename . '"');
        echo IntelligenceService::reportMarkdown($report);
        exit;
    }

    public static function email(array $params): never
    {
        $user = Auth::requireUser();
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        $report = IntelligenceService::analyze($meeting);
        $to = trim((string) (\ItaMeet\Support\Request::raw('email') ?? $user['email']));
        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
            throw new ApiException('validation_failed', 'Enter a valid email address.', 422, ['email' => 'invalid']);
        }
        $body = IntelligenceService::reportMarkdown($report);
        Database::pdo()->prepare('INSERT INTO mail_outbox (to_email, subject, body) VALUES (?, ?, ?)')
            ->execute([$to, 'ITA Meet intelligence report — ' . $meeting['title'], $body]);
        Auth::audit((int) $user['id'], 'meeting.intelligence_queued', 'meeting', (int) $meeting['id'], ['to' => $to]);
        Response::json(['ok' => true, 'message' => 'The report has been queued in the mail outbox.', 'to' => $to]);
    }
}
