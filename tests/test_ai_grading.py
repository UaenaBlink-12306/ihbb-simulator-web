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
    @patch.object(server, 'DEEPSEEK_API_KEY', 'fixture-only')
    @patch.object(server, 'call_deepseek', return_value={"correct": True, "reason": "Spelling."})
    def test_numbered_answer_decisions_do_not_use_provider(self, provider):
        for expected, given, correct in [
            ("World War Two", "World War II", True),
            ("World War One", "World War 2", False),
            ("Dom Pedro II", "Dom Pedro I", False),
            ("Dom Pedro II", "Dom Pedro 2", True),
            ("Louis XVI", "Louis XIV", False),
        ]:
            with self.subTest(expected=expected, given=given):
                result = server.grade_with_deepseek({"expected": expected, "user_answer": given})
                self.assertIs(result["correct"], correct)
        provider.assert_not_called()

    @patch.object(server, 'DEEPSEEK_API_KEY', 'fixture-only')
    @patch.object(server, 'call_deepseek')
    def test_exact_year_ignores_prompt_text_without_granting_partial_credit(self, provider):
        for guess, correct in [('1918', True), ('1917', False), ('18', False), ('in １９１８.', True), ('19 18', False)]:
            result = server.grade_with_deepseek({"expected": '1918 (prompt on “18”)', "user_answer": guess})
            self.assertEqual(result["correct"], correct, guess)
            self.assertEqual(result["source"], "local")
        provider.assert_not_called()
        self.assertIsNone(server.exact_year_answer('1918', '1917–1919', []))
        self.assertTrue(server.exact_year_answer('November 1918', '1918', ['November 1918'], 'Name this year.'))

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
