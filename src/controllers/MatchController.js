class MatchController {
  constructor(service) {
    this.service = service;
  }

  match = (req, res) => {
    const symptoms = Array.isArray(req.body?.symptoms)
      ? req.body.symptoms
      : [];

    const result = this.service.match(symptoms);

    return res.status(
      result.valid || result.status === 'Urgent' ? 200 : 400
    ).json(result);
  };
}

module.exports = MatchController;
