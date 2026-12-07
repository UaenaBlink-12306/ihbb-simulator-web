import json
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import requests
import server


def completion(value):
    response = Mock()
    response.raise_for_status.return_value = None
    response.json.return_value = {"choices": [{"message": {"content": value}}]}
    return response


class GradingRecoveryTests(unittest.TestCase):
    @patch.object(server, 'DEEPSEEK_API_KEY', '')
    def test_official_answer_lines_and_pending_rulings(self):
        cases = json.loads(Path(__file__).with_name('answer-judge-cases.json').read_text())
        for case in cases:
            with self.subTest(answer=case['typed']):
                result = server.grade_with_deepseek({'expected': case['answer'], 'aliases': case.get('givenAliases'),
                                                     'user_answer': case['typed']})
                self.assertIs(result['correct'], case['correct'])
                if case['correct'] is None:
                    self.assertEqual(result['status'], 'pending')
                answer, aliases, instructions = server.parse_answer(case['answer'], case.get('givenAliases'))
                if 'canonical' in case:
                    self.assertEqual(answer, case['canonical'])
                if 'aliases' in case:
                    self.assertEqual(aliases, case['aliases'])
                if 'rules' in case:
                    self.assertEqual(instructions, case['rules'])

    @patch.object(server.time, 'sleep')
    @patch.object(server.requests, 'post')
    def test_transient_connection_failure_recovers(self, post, sleep):
        post.side_effect = [requests.ConnectionError('offline'), completion('{"correct": true}')]
        self.assertTrue(server.call_deepseek([], timeout=12)['correct'])
        self.assertEqual(post.call_count, 2)

    @patch.object(server.time, 'sleep')
    @patch.object(server.requests, 'post')
    def test_provider_key_errors_are_not_retried(self, post, sleep):
        response = requests.Response()
        response.status_code = 401
        post.side_effect = requests.HTTPError(response=response)
        with self.assertRaises(requests.HTTPError):
            server.call_deepseek([])
        self.assertEqual(post.call_count, 1)
        sleep.assert_not_called()

    @patch.object(server.time, 'sleep')
    @patch.object(server.requests, 'post')
    def test_empty_provider_json_recovers_without_json_mode(self, post, sleep):
        post.side_effect = [completion(''), completion('{"correct": false}')]
        self.assertFalse(server.call_deepseek([])['correct'])
        self.assertEqual(post.call_count, 2)
        self.assertNotIn('response_format', post.call_args.kwargs['json'])

    @patch.object(server, 'DEEPSEEK_API_KEY', 'fixture-only')
    @patch.object(server, 'call_deepseek', side_effect=requests.Timeout('simulated'))
    def test_coaching_outage_does_not_change_locked_verdict(self, provider):
        result = server.grade_with_deepseek({
            'question': 'Test question', 'expected': 'Rome', 'user_answer': 'Rome',
            'coach_enabled': True, 'coach_only': True, 'correct': False, 'reason': 'Prior AI verdict'
        })
        self.assertFalse(result['correct'])
        self.assertEqual(result['reason'], 'Prior AI verdict')
        self.assertEqual(result['source'], 'fallback')
        self.assertIsNotNone(result['coach'])


if __name__ == '__main__':
    unittest.main()
