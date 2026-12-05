"""Transport (যাতায়াত): buses, trains and flights from Jashore that the admin enters, shown in the app."""
import unittest

from helpers import ServerTest


class TransportTest(ServerTest):
    def test_admin_enters_routes_and_the_app_gets_them_cleaned(self):
        adm = self.srv.admin()
        self.assertEqual(self.srv.client().get('/bootstrap')[1]['transport'], [])     # nothing until the admin adds it
        self.ok(adm.put('/admin/settings/transport', [
            {'id': 'tbus1', 'mode': 'bus', 'operator': 'পরিবহন ক', 'to': 'ঢাকা', 'times': ['২২:১৫', '7.30', '25:00', '07:30'],
             'offDays': ['5', '9'], 'fares': [{'c': 'এসি', 'fare': '১,২০০'}, {'c': '', 'fare': 5}, {'c': 'নন-এসি', 'fare': 'x'}],
             'booking': 'javascript:alert(1)', 'mapUrl': 'https://evil.example/x', 'phones': ['০১৭১১-০০০০০০', '<b>'], 'mode2': 'x'},
            {'id': 'tbus2', 'mode': 'rocket', 'operator': 'পরিবহন খ', 'to': 'খুলনা', 'active': False},
            {'operator': '', 'to': 'ঢাকা'},                                             # no name: dropped
        ]))
        rows = self.srv.client().get('/bootstrap')[1]['transport']
        self.assertEqual([r['id'] for r in rows], ['tbus1'])                            # switched-off routes stay out of the app
        r = rows[0]
        self.assertEqual(r['times'], ['07:30', '22:15'])                                # HH:MM, sorted, no impossible times
        self.assertEqual(r['offDays'], [5])
        self.assertEqual(r['fares'], [{'c': 'এসি', 'fare': 1200}])
        self.assertEqual(r['phones'], ['01711000000'])
        for k in ('booking', 'mapUrl', 'mode2'):                                      # only http(s) links, only known fields
            self.assertNotIn(k, r)
        stored = adm.get('/admin/settings/transport')[1]
        self.assertEqual(stored[1]['mode'], 'bus')                                     # unknown kinds become a bus
        self.assertFalse(stored[1]['active'])

    def test_who_may_change_routes(self):
        adm = self.srv.admin()
        self.ok(adm.post('/admin/admins', {'username': 'trmod', 'password': 'Mod#pass2026', 'role': 'moderator'}))
        mod = self.srv.client()
        self.ok(mod.post('/admin/login', {'username': 'trmod', 'password': 'Mod#pass2026'}))
        self.ok(mod.put('/admin/settings/transport', [{'id': 'tm1', 'operator': 'ট্রেন ক', 'to': 'রাজশাহী', 'mode': 'train'}]))
        self.assertIn(self.srv.client().put('/admin/settings/transport', [])[0], (401, 403))    # the public cannot

    def test_wrong_info_report_reaches_the_admin(self):
        adm = self.srv.admin()
        self.ok(adm.put('/admin/settings/transport', [{'id': 'trep', 'operator': 'পরিবহন গ', 'to': 'যশোর-বেনাপোল', 'times': ['08:00']}]))
        self.ok(self.srv.client().post('/reports', {'transport': 'trep', 'reason': 'সময় বদলেছে'}))
        rep = next(r for r in adm.get('/admin/reports')[1] if r['reason'] == 'সময় বদলেছে')
        self.assertEqual((rep['kind'], rep['listingName']), ('transport', 'পরিবহন গ → যশোর-বেনাপোল'))


if __name__ == '__main__':
    unittest.main()
