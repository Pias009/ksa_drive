import 'dart:io';

import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import '../ui/feedback.dart';
import 'api.dart';
import 'nav.dart';

/// Gets a ride receipt PDF (sent only to the logged-in passenger / chauffeur) and opens it in the phone's PDF viewer.
/// [download] keeps a copy in the app's documents folder, like the website's "Download PDF".
Future<void> openReceipt(String url, {bool download = false}) async {
  try {
    final bytes = await Api.I.bytes(download ? '$url?download=1' : url);
    final id = url.split('/').where((p) => p.isNotEmpty).toList();
    final name = 'goti-receipt-${id.length >= 2 ? id[id.length - 2] : 'ride'}.pdf';
    final dir = download ? await getApplicationDocumentsDirectory() : await getTemporaryDirectory();
    final file = File('${dir.path}/$name');
    await file.writeAsBytes(bytes, flush: true);
    if (download) toast('Receipt saved', body: name, tone: ToastTone.success);
    final res = await OpenFilex.open(file.path, type: 'application/pdf');
    if (res.type != ResultType.done && !download) toastError('No app on this phone can open PDF files.');
  } catch (e) {
    toastError(errorText(e));
  }
}
