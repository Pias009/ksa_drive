import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/live.dart';
import '../core/nav.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// Loads one screen's data from the server, shows a spinner / error with "Try again", and loads again when
/// something changed (a notification arrived), when pulled down, or every [poll].
/// A `{ redirect }` answer (the website would send the person elsewhere) opens that screen instead.
class Loaded extends StatefulWidget {
  const Loaded({super.key, required this.path, this.query, required this.builder, this.poll});
  final String path;
  final Map<String, String?>? query;
  final Duration? poll;
  final Widget Function(BuildContext context, Json data, Future<void> Function() reload) builder;

  @override
  State<Loaded> createState() => LoadedState();
}

class LoadedState extends State<Loaded> {
  Json? _data;
  String? _error;
  Poller? _poller;
  bool _first = true;

  @override
  void initState() {
    super.initState();
    _poller = Poller(_load, widget.poll ?? const Duration(days: 1));
  }

  @override
  void didUpdateWidget(covariant Loaded oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.path != widget.path || oldWidget.query.toString() != widget.query.toString()) {
      setState(() {
        _data = null;
        _first = true;
      });
      _poller?.refresh();
    }
  }

  @override
  void dispose() {
    _poller?.stop();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = await Api.I.get(widget.path, query: widget.query);
      if (!mounted) return;
      final to = d.s('redirect');
      if (to != null && to.isNotEmpty) {
        goPath(context, to);
        return;
      }
      setState(() {
        _data = d;
        _error = null;
        _first = false;
      });
    } catch (e) {
      if (!mounted) return;
      // keep showing what we had; only a first load shows the error
      setState(() {
        if (_data == null) _error = errorText(e);
        _first = false;
      });
    }
  }

  Future<void> reload() async => _load();

  @override
  Widget build(BuildContext context) {
    if (_data == null) {
      return Loader(
        loading: _first || _error == null,
        error: _error,
        onRetry: () {
          setState(() {
            _first = true;
            _error = null;
          });
          _load();
        },
        builder: (_) => const SizedBox.shrink(),
      );
    }
    return RefreshIndicator(color: C.brand600, onRefresh: _load, child: widget.builder(context, _data!, _load));
  }
}
