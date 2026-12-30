import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/api.dart';
import '../core/nav.dart';
import '../ui/feedback.dart';
import 'driver_parts.dart';

/// A ride the team assigned: slide to accept, or decline with a reason.
class AssignmentCard extends StatefulWidget {
  const AssignmentCard({super.key, required this.it, required this.onDone, this.onAccepted});
  final Json it;
  final Future<void> Function() onDone;

  /// Just before the ride's page opens.
  final VoidCallback? onAccepted;
  @override
  State<AssignmentCard> createState() => _AssignmentCardState();
}

class _AssignmentCardState extends State<AssignmentCard> {
  bool _pending = false;

  Future<void> _respond(bool accept, [String reason = '']) async {
    setState(() => _pending = true);
    final id = widget.it.s('id');
    final router = GoRouter.of(context); // the list can drop this card before the answer is in
    try {
      await Api.I.act('respondAssignment', args: [id, accept, reason]);
      if (accept) {
        toast('Ride accepted', body: 'Head to the pickup on time.', tone: ToastTone.success);
        widget.onAccepted?.call();
        router.go('/driver/ride/$id'); // not push: Back must not return to the accept page
      } else {
        toast('Ride declined', tone: ToastTone.info, sound: 'tap');
      }
    } catch (e) {
      toastError(errorText(e));
    } finally {
      await widget.onDone(); // locked until the list knows the answer
      if (mounted) setState(() => _pending = false);
    }
  }

  Future<void> _decline(String reason) async {
    final ok = await confirmSheet(title: 'Decline this ride?', body: reason.isNotEmpty ? 'Reason: $reason' : 'The team will assign it to another chauffeur.', confirmLabel: 'Decline', danger: true);
    if (ok) _respond(false, reason);
  }

  @override
  Widget build(BuildContext context) => OfferCard(it: widget.it, pending: _pending, onAccept: () => _respond(true), onDecline: _decline);
}

/// An open offer (admin mode off): slide to accept; the other offers stay on screen.
class OfferItem extends StatefulWidget {
  const OfferItem({super.key, required this.it, required this.onSkip, required this.onDone, this.skipLabel = 'Skip'});
  final Json it;
  final VoidCallback onSkip;
  final Future<void> Function() onDone;
  final String skipLabel;
  @override
  State<OfferItem> createState() => _OfferItemState();
}

class _OfferItemState extends State<OfferItem> {
  bool _pending = false;
  Future<void> _accept() async {
    setState(() => _pending = true);
    try {
      await Api.I.act('acceptOffer', args: [widget.it.s('id')]);
      toast('Ride accepted', body: "It's in your upcoming rides. Your other offers are still here.", tone: ToastTone.success);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      await widget.onDone();
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) => OfferCard(it: widget.it, pending: _pending, onAccept: _accept, onDecline: (_) => widget.onSkip(), quickDecline: widget.skipLabel);
}
