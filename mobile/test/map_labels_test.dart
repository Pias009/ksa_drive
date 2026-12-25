import 'package:flutter_test/flutter_test.dart';
import 'package:goti/widgets/map_base.dart';

void main() {
  // the map plugin asks for every setting (skipNulls: false); a null font leaves the map empty
  test('English names change only the text of a map label', () {
    expect(const EnglishNames().toJson(skipNulls: false).keys, ['text-field']);
  });

  test('road numbers keep their number', () {
    expect(isNameLabel(['get', 'name']), isTrue);
    expect(isNameLabel('{name:latin}'), isTrue);
    expect(isNameLabel(['to-string', ['get', 'ref']]), isFalse);
    expect(isNameLabel(null), isFalse);
  });
}
